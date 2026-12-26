import { expect, type Page, test } from "@playwright/test";
import { demoPlaidItems } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const at = "2030-11-10T12:00:00.000Z";
const none = { added: 0, updated: 0, removed: 0 };
const bank = demoPlaidItems()[0];

const account = (id: string) => ({
  entity: "account",
  entityId: id,
  field: "*",
  before: null,
  after: { id, institution: bank?.institutionName },
  label: id,
});

const link = {
  id: "b-link",
  at,
  actor: { kind: "sync", source: "plaid" },
  sessionId: `link:${bank?.itemId}`,
  connectionId: bank?.itemId,
  counts: none,
  rows: ["plaid:a", "plaid:b", "plaid:c"].map(account),
};

const closing = (id: string, time: string, closed = true) => ({
  id,
  at: time,
  actor: id === "first" ? { kind: "user" } : { kind: "agent", clientId: "c", name: "Claude" },
  rows: [
    {
      entity: "account",
      entityId: "plaid:a",
      field: "closed_on",
      before: closed ? null : "2030-11-10",
      after: closed ? "2030-11-10" : null,
      label: "Example 401k",
    },
  ],
});

const open = async (page: Page, batches: unknown[]) => {
  const posts: string[] = [];
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
    [`GET /api/plaid/runs/link:${bank?.itemId}/undo`]: (r) => r.fulfill({ json: { ok: true } }),
    [`POST /api/plaid/runs/link:${bank?.itemId}/undo`]: (r) => {
      posts.push("run");
      return r.fulfill({ json: { skipped: [] } });
    },
    "POST /api/changes/first/undo": (r) =>
      r.fulfill({ status: 409, json: { error: "a later change edited the same fields" } }),
  });
  return posts;
};

test("a link says what it was and asks before it is undone", async ({ page }) => {
  const posts = await open(page, [link]);
  const row = page.locator(`[data-run="link:${bank?.itemId}"]`);
  await expect(row).toContainText(`Linked ${bank?.institutionName}`);
  await expect(row).toContainText("3 accounts");
  await expect(row).not.toContainText("0 added");
  await row.getByRole("button", { name: `Undo linking ${bank?.institutionName}` }).click();
  await expect(row).toContainText(`Removes accounts from ${bank?.institutionName}`);
  await expect(row.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(posts).toEqual([]);
  await row.getByRole("button", { name: "Cancel" }).click();
  await row.getByRole("button", { name: /Undo linking/ }).click();
  await row.getByRole("button", { name: "Confirm undo" }).click();
  await expect.poll(() => posts).toEqual(["run"]);
});

const later = () => [closing("second", "2030-11-12T12:00:00.000Z", false), closing("first", at)];

test("a refused undo says in one line which later change goes first", async ({ page }) => {
  await open(page, later());
  const first = page.locator('[data-batch="first"]');
  await first.getByRole("button", { name: /^Undo/ }).click();
  await expect(first.getByRole("status")).toHaveText("Undo Example 401k, Nov 12 first");
  await expect(page.locator(".toast")).toHaveCount(0);
  await first.getByRole("button", { name: "Example 401k, Nov 12" }).click();
  await expect(page.locator('[data-batch="second"]')).toBeFocused();
});

test("an already undone change names nothing to undo first", async ({ page }) => {
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches: later(), next: null } }),
    "POST /api/changes/first/undo": (r) =>
      r.fulfill({ status: 409, json: { error: "change was already undone" } }),
  });
  const first = page.locator('[data-batch="first"]');
  await first.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator(".toast")).toContainText("Already undone");
  await expect(first.getByRole("status")).toHaveCount(0);
});

test("a refused undo with nothing to point at still says so", async ({ page }) => {
  await open(page, [closing("first", at)]);
  await page.locator('[data-batch="first"]').getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator(".toast")).toContainText("Nothing was undone");
});

const fromBank = (id: string, sessionId: string, time = "2030-11-12T12:00:00.000Z") => ({
  id,
  at: time,
  actor: { kind: "sync", source: "plaid" },
  sessionId,
  connectionId: bank?.itemId,
  counts: { added: 0, updated: 0, removed: 1 },
  rows: [{ ...account("plaid:a"), before: { id: "plaid:a" }, after: null }],
});

const refusedUndo = async (page: Page) => {
  const first = page.locator('[data-batch="first"]');
  await first.getByRole("button", { name: /^Undo/ }).click();
  return first.getByRole("status");
};

test("a later bank sync that can be undone is named and jumped to", async ({ page }) => {
  await open(page, [fromBank("sync", "run-1"), closing("first", at)]);
  const line = await refusedUndo(page);
  await expect(line).toHaveText("Undo the bank sync, Nov 12 first.");
  await line.getByRole("button", { name: "the bank sync, Nov 12" }).click();
  const row = page.locator('[data-run="run-1"]');
  await expect(row).toBeFocused();
  await expect(row.getByRole("button", { name: /^Undo sync/ })).toBeVisible();
});

test("an older bank sync with no Undo is said, with nothing to press", async ({ page }) => {
  const newer = { ...fromBank("newer", "run-2", "2030-11-13T12:00:00.000Z"), rows: [] };
  await open(page, [newer, fromBank("sync", "run-1"), closing("first", at)]);
  const line = await refusedUndo(page);
  await expect(line).toHaveText("Changed by the bank sync, Nov 12. Cannot undo.");
  await expect(line.getByRole("button")).toHaveCount(0);
});

test("a later link that can be undone is named and jumped to", async ({ page }) => {
  await open(page, [fromBank("relink", `link:${bank?.itemId}`), closing("first", at)]);
  const line = await refusedUndo(page);
  await expect(line).toHaveText(`Undo linking ${bank?.institutionName}, Nov 12 first`);
  await line.getByRole("button").click();
  await expect(page.locator(`[data-run="link:${bank?.itemId}"]`)).toBeFocused();
});

test("a later link with no Undo of its own is said, with nothing to press", async ({ page }) => {
  await open(page, [
    { ...fromBank("newer", "run-2", "2030-11-13T12:00:00.000Z"), rows: [] },
    { ...fromBank("relink", `link:${bank?.itemId}`), rows: [account("plaid:a")] },
    closing("first", at),
  ]);
  await expect(page.locator(`[data-run="link:${bank?.itemId}"]`)).toBeVisible();
  const line = await refusedUndo(page);
  await expect(line).toHaveText("Changed by the bank link, Nov 12. Cannot undo.");
  await expect(line.getByRole("button")).toHaveCount(0);
});

test("a later step in an agent session is jumped to", async ({ page }) => {
  await open(page, [
    { ...closing("second", "2030-11-12T12:00:00.000Z", false), sessionId: "s1" },
    closing("first", at),
  ]);
  const line = await refusedUndo(page);
  await line.getByRole("button").click();
  await expect(page.locator('[data-batch="second"]')).toBeFocused();
});

test("two later syncs on one row point at the newest sync first", async ({ page }) => {
  const newer = {
    ...fromBank("newer", "run-2", "2030-11-13T12:00:00.000Z"),
    rows: [{ ...account("plaid:a"), field: "name", before: "Old", after: "New" }],
  };
  await open(page, [newer, fromBank("sync", "run-1"), closing("first", at)]);
  const line = await refusedUndo(page);
  await expect(line).toHaveText("Undo the bank sync, Nov 13 first.");
  await line.getByRole("button", { name: "the bank sync, Nov 13" }).click();
  await expect(page.locator('[data-run="run-2"]')).toBeFocused();
});

test("a refused undo inside an agent session says what goes first", async ({ page }) => {
  const mine = { ...closing("first", at), actor: closing("x", at).actor, sessionId: "s1" };
  await open(page, [closing("second", "2030-11-12T12:00:00.000Z", false), mine]);
  const line = await refusedUndo(page);
  await expect(line).toHaveText("Undo Example 401k, Nov 12 first");
  await expect(page.locator(".toast")).toHaveCount(0);
});

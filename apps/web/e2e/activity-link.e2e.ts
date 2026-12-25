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

const closing = (id: string, time: string, label: string) => ({
  id,
  at: time,
  actor: id === "first" ? { kind: "user" } : { kind: "agent", clientId: "c", name: "Claude" },
  rows: [
    {
      entity: "account",
      entityId: "plaid:a",
      field: "closed_on",
      before: null,
      after: "2030-11-10",
      label,
    },
  ],
});

const open = async (page: Page, batches: unknown[]) => {
  const posts: string[] = [];
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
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

test("a refused undo names the later change that has to go first", async ({ page }) => {
  await open(page, [
    closing("second", "2030-11-12T12:00:00.000Z", "Example Roth"),
    closing("first", at, "Example 401k"),
  ]);
  const first = page.locator(".act-batch").filter({ hasText: "Example 401k" });
  await first.getByRole("button", { name: /^Undo/ }).click();
  await expect(first).toContainText("Undo first");
  await expect(first).toContainText("Example Roth Nov 12");
});

test("an already undone change names nothing to undo first", async ({ page }) => {
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) =>
      r.fulfill({
        json: {
          batches: [
            closing("second", "2030-11-12T12:00:00.000Z", "Example Roth"),
            closing("first", at, "Example 401k"),
          ],
          next: null,
        },
      }),
    "POST /api/changes/first/undo": (r) =>
      r.fulfill({ status: 409, json: { error: "change was already undone" } }),
  });
  const first = page.locator(".act-batch").filter({ hasText: "Example 401k" });
  await first.getByRole("button", { name: /^Undo/ }).click();
  await expect(page.locator(".toast")).toContainText("Already undone");
  await expect(first).not.toContainText("Undo first");
});

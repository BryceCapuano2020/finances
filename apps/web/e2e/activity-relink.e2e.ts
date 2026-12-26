import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const at = "2030-11-10T12:00:00.000Z";
const later = "2030-11-10T12:05:00.000Z";

const account = (id: string, name: string, made: boolean) => ({
  entity: "account",
  entityId: id,
  field: "*",
  before: made ? null : { id, name },
  after: made ? { id, name } : null,
  label: name,
});

const hidden = (id: string, name: string) => ({
  entity: "account",
  entityId: id,
  field: "hidden",
  before: 0,
  after: 1,
  label: name,
});

const user = { kind: "user" };
const bank = { kind: "sync", source: "plaid", name: "Example Bank" };

const batches = [
  { id: "edit", at: later, actor: user, rows: [hidden("a1", "Example savings")] },
  {
    id: "reversal",
    at: later,
    actor: user,
    undoes: "link",
    relink: true,
    rows: [account("plaid:a", "Example 401k", false)],
  },
  {
    id: "link",
    at,
    actor: bank,
    sessionId: "link:item-1",
    undoneBy: "reversal",
    relink: true,
    rows: [account("plaid:a", "Example 401k", true)],
  },
  {
    id: "older",
    at,
    actor: user,
    undoes: "off-the-page",
    relink: true,
    rows: [account("plaid:b", "Example brokerage", false)],
  },
  { id: "old", at, actor: user, undoneBy: "back", rows: [hidden("a2", "Example IRA")] },
];

test("an undone link's entries offer no Undo or Redo, and other entries still do", async ({
  page,
}, info) => {
  await openLive(page, "/settings/activity", {
    "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
  });
  const entry = (id: string) => page.locator(`[data-batch="${id}"]`);
  const offers = (id: string) => entry(id).getByRole("button", { name: /^(Undo|Redo)\b/ });
  await expect(entry("older")).toBeVisible();
  await entry("older").hover();
  await expect(offers("older")).toHaveCount(0);
  const linked = page.getByRole("listitem").filter({ hasText: "Bank feed" });
  await expect(linked).toContainText("Undone");
  await expect(linked.getByRole("button", { name: /Undo|Redo/ })).toHaveCount(0);
  await expect(offers("edit")).toHaveCount(1);
  await expect(offers("old")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("relink.png"), fullPage: true });
});

import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const rows = (page: Page) => page.locator("[data-rule]");
const rowFor = (page: Page, text: string) => rows(page).filter({ hasText: text }).first();
const ids = (page: Page) =>
  rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-rule")));

test("the table has one header row and reads When and Then", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(page.getByRole("button", { name: "New rule" })).toBeVisible();
  await expect(page.locator(".rules-head > *")).toHaveText([
    "Order",
    "When",
    "Then",
    "Matches",
    "Last match",
    "",
  ]);
  await expect(page.locator(".rules-head [title='First match wins']")).toHaveText("Order");
  await expect(page.getByText("Details")).toHaveCount(0);
  await expect(page.getByText(/\bsets\b/)).toHaveCount(0);
  const market = rowFor(page, "Corner Market");
  await expect(market.locator(".rule-when")).toContainText("Merchant is");
  await expect(market.locator(".rule-when .pill")).toHaveText("Corner Market");
  await expect(market.locator(".rule-then .pill")).toContainText("Groceries");
  await expect(market.locator(".rule-then svg")).toHaveCount(1);
  await expect(market.locator(".rule-matches")).toHaveText(/^\d+$/);
  await expect(market.locator(".rule-last")).toHaveText(/\w+ \d+/);
});

test("duplicates, blocked rules and unused rules are marked", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rowFor(page, "Corner Market").getByText("Duplicate")).toHaveCount(0);
  await expect(page.locator("[data-rule='rule1b']").getByText("Duplicate")).toBeVisible();
  await expect(
    page.locator("[data-rule='rule3b']").getByText("Blocked by a rule above"),
  ).toBeVisible();
  await expect(
    page.locator("[data-rule='rule3']").getByText("Blocked by a rule above"),
  ).toHaveCount(0);
  const unused = page.locator(".rules-unused");
  await expect(unused.getByRole("heading")).toHaveText("Unused 2");
  await expect(unused.locator("[data-rule]")).toHaveCount(2);
  await expect(page.locator(".rules-main [data-rule='rule5']")).toHaveCount(0);
});

test("Clean up removes unused rules and Undo brings them back", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await page.getByRole("button", { name: "Clean up" }).click();
  await expect(page.getByText("Removed 2 unused rules")).toBeVisible();
  await expect(page.locator(".rules-unused")).toHaveCount(0);
  expect(await ids(page)).toEqual(before.filter((id) => id !== "rule5" && id !== "rule6"));
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => ids(page)).toEqual(before);
});

test("Alt with the arrow keys moves a rule and shows a toast", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await page.locator("[data-rule='rule2'] .rule-handle").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByText("Moved to 2")).toBeVisible();
  const after = await ids(page);
  expect(after.indexOf("rule2")).toBe(before.indexOf("rule2") - 1);
  await expect(page.locator("[data-rule='rule2'] .rule-handle")).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await ids(page)).toEqual(before);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).last().click();
});

test("dragging a row reorders the rules", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await page
    .locator("[data-rule='rule2'] .rule-handle")
    .dragTo(page.locator("[data-rule='rule1']"));
  await expect(page.getByText("Moved to 1")).toBeVisible();
  const after = await ids(page);
  expect(after.slice(0, 2)).toEqual(["rule2", "rule1"]);
  expect(after).toHaveLength(before.length);
});

test("delete shows on hover and gives Undo in place", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  const row = page.locator("[data-rule='rule2']");
  const del = row.getByRole("button", { name: /Delete rule/ });
  await expect(del).toHaveCSS("opacity", "0");
  await row.hover();
  await expect(del).toHaveCSS("opacity", "1");
  await del.click();
  await expect(page.getByText("Rule deleted")).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => ids(page)).toEqual(before);
});

test("clicking a row opens the editor with a live preview that links to transactions", async ({
  page,
}) => {
  await openDemo(page, "/settings/rules");
  await rowFor(page, "Corner Market").locator(".rule-when").click();
  const editor = page.getByRole("complementary", { name: "Edit rule" });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel("Merchant", { exact: true })).toHaveValue("Corner Market");
  const preview = editor.locator(".rule-preview");
  await expect(preview.locator(".rule-preview-count")).toHaveText(/^\d+ transactions$/);
  const link = preview.locator("a.tx-link").first();
  await expect(link).toHaveAttribute("href", /#\/spending\/transactions\?tx=/);
  await editor.getByLabel("Merchant", { exact: true }).fill("Nowhere Special");
  await expect(preview.locator(".rule-preview-count")).toHaveText("0 transactions");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toHaveCount(0);
});

test("the match count opens the editor on that rule", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator("[data-rule='rule3'] .rule-matches button").click();
  await expect(page.getByRole("complementary", { name: "Edit rule" })).toBeVisible();
});

test("editing saves every condition and action", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator("[data-rule='rule2'] .rule-when").click();
  const editor = page.getByRole("complementary", { name: "Edit rule" });
  await pick(editor, "Merchant match", "is");
  await editor.getByLabel("Merchant", { exact: true }).fill("Bluebird Coffee");
  await pick(editor, "Amount", "Between");
  await editor.getByLabel("From", { exact: true }).fill("4");
  await editor.getByLabel("To", { exact: true }).fill("9");
  await pick(editor, "Account", "Example Card Co 2001");
  await editor.getByLabel("Rename merchant").fill("Bluebird");
  await pick(editor, "Payback for", "Restaurants");
  await editor.getByRole("button", { name: "Tag trip" }).click();
  await expect(editor.getByText("Tags", { exact: true })).toBeVisible();
  await editor.getByLabel("New tag").fill("errands");
  await editor.getByRole("button", { name: "Add tag" }).click();
  await expect(editor.getByRole("button", { name: "Tag errands" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await editor.getByLabel("Hide from spending").check();
  await editor.getByRole("button", { name: "Save" }).click();
  const row = page.locator("[data-rule='rule2']");
  await expect(row.locator(".rule-when")).toContainText("Merchant is");
  await expect(row.locator(".rule-when")).toContainText("Amount between");
  await expect(row.locator(".rule-when")).toContainText("$4 to $9");
  await expect(row.locator(".rule-when")).toContainText("Example Card Co 2001");
  await expect(row.locator(".rule-then")).toContainText("Rename to");
  await expect(row.locator(".rule-then")).toContainText("Payback for Restaurants");
  await expect(row.locator(".rule-then")).toContainText("trip");
  await expect(row.locator(".rule-then")).toContainText("errands");
  await expect(row.locator(".rule-then")).toContainText("Hide");
});

test("New rule adds a rule at the top", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const count = (await ids(page)).length;
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = page.getByRole("complementary", { name: "New rule" });
  await editor.getByLabel("Merchant", { exact: true }).fill("Harbor Ramen");
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await pick(editor, "Category", "Restaurants");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(rows(page)).toHaveCount(count + 1);
  await expect(rows(page).first().locator(".rule-when .pill")).toHaveText("Harbor Ramen");
});

test("the Matches column leaves out charges a rule above already caught", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(page.locator("[data-rule='rule3b'] .rule-matches")).toHaveText("0");
  await expect(page.locator("[data-rule='rule3'] .rule-matches")).not.toHaveText("0");
});

test("rules work on messy live data and persist moves, deletes and undo", async ({ page }) => {
  const snapshot = demoSnapshot();
  const { mask: _mask, ...template } = snapshot.accounts[0] as (typeof snapshot.accounts)[number];
  snapshot.accounts = [
    { ...template, id: "a-ira", name: "ALEX SAMPLE ROTH IRA (...5678)", type: "investment" },
    { ...template, id: "a-venmo", name: "Personal Profile", institution: "Venmo - Personal" },
  ];
  const base = { date: "2030-12-05", pending: false, reviewed: true, notes: "", categoryId: null };
  snapshot.transactions = [
    {
      ...base,
      id: "p1",
      accountId: "a-venmo",
      merchant: "Jordan Lee",
      rawDescription: "",
      amountCents: 4000,
    },
    {
      ...base,
      id: "p2",
      accountId: "a-venmo",
      merchant: "Jordan Lee",
      rawDescription: "",
      amountCents: 4000,
      pending: true,
    },
  ];
  snapshot.rules = [
    {
      id: "m1",
      criteria: { merchant: { op: "eq", value: "Jordan Lee" }, accountIds: ["a-venmo"] },
      actions: { paybackCategoryId: "restaurants" },
    },
    {
      id: "m3",
      criteria: { accountIds: ["a-ira"] },
      actions: { hide: true },
    },
    {
      id: "m2",
      criteria: { merchant: { op: "eq", value: "Jordan Lee" } },
      actions: { hide: true },
    },
  ];
  const calls: string[] = [];
  const record = (label: string, body: unknown) => async (r: import("@playwright/test").Route) => {
    calls.push(`${label} ${r.request().postData() ?? ""}`);
    await respond(200, body)(r);
  };
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": respond(200, snapshot),
    "PUT /api/rules/order": record("order", []),
    "DELETE /api/rules/m2": record("delete", {}),
    "POST /api/rules": record("create", {
      id: "m2b",
      criteria: snapshot.rules[1]?.criteria,
      actions: snapshot.rules[1]?.actions,
    }),
  });
  await expect(page.locator("[data-rule='m1'] .rule-when")).toContainText("Personal Profile");
  await expect(page.locator("[data-rule='m1'] .rule-matches")).toHaveText("1");
  await expect(page.locator("[data-rule='m3'] .rule-when")).toContainText("ALEX SAMPLE ROTH IRA");
  await expect(page.locator("[data-rule='m3'] .rule-when")).not.toContainText("(...");
  await page.locator("[data-rule='m2']").hover();
  await page
    .locator("[data-rule='m2']")
    .getByRole("button", { name: /Delete rule/ })
    .click();
  await expect.poll(() => calls.some((c) => c.startsWith("delete"))).toBe(true);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => calls.some((c) => c.startsWith("create"))).toBe(true);
  await expect
    .poll(() => calls.filter((c) => c.startsWith("order")).at(-1))
    .toContain('"ids":["m1","m3","m2b"]');
  await goTo(page, "/settings/rules");
});

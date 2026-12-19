import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const rows = (page: Page) => page.locator("[data-rule]");
const rowFor = (page: Page, text: string) => rows(page).filter({ hasText: text }).first();
const ids = (page: Page) =>
  rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-rule")));
const rule = (page: Page, id: string) => page.locator(`[data-rule='${id}']`);
const editorOf = (page: Page, name = "Edit rule") => page.getByRole("complementary", { name });
const openUnused = (page: Page) => page.locator(".rules-unused summary").click();

test.use({ viewport: { width: 1440, height: 900 } });

test("the table has one header row with four columns and no Last match", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(page.getByRole("button", { name: "New rule" })).toBeVisible();
  await expect(page.locator(".rules-head > *")).toHaveText(["Order", "When", "Then", "Matches"]);
  await expect(page.locator(".rules-head [title='First match wins']")).toHaveText("Order");
  await expect(page.getByText("Last match")).toHaveCount(0);
  await expect(page.getByText("Details")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Delete rule/ })).toHaveCount(0);
});

test("a row is plain merchant text and a category chip", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const market = rowFor(page, "Corner Market");
  await expect(market.locator(".rule-when")).toHaveText("Corner Market");
  await expect(market.locator(".rule-when .pill")).toHaveCount(0);
  await expect(market.locator(".pill")).toHaveCount(1);
  await expect(market.locator(".pill")).toHaveText("Groceries");
  await expect(market.locator(".pill svg")).toHaveCount(1);
  await expect(rule(page, "rule2").locator(".rule-when")).toHaveText("contains Coffee");
  await expect(rule(page, "rule3").locator(".rule-when")).toHaveText(/^Ironworks Gym$/);
  await expect(rule(page, "rule6").locator(".rule-when")).toHaveText(
    "Sam Rivera and Example Bank 1001",
  );
  await expect(rule(page, "rule6").locator(".rule-then")).toHaveText("Payback for Restaurants");
  await expect(rule(page, "rule6").locator(".pill")).toHaveCount(0);
  await expect(rule(page, "rule3b").locator(".rule-then")).toHaveText("ShoppingTag work");
  await expect(rule(page, "rule3b").locator(".pill")).toHaveCount(1);
});

test("every row is one line at 1440", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await openUnused(page);
  const heights = await rows(page).evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().height)),
  );
  expect(heights.length).toBeGreaterThan(5);
  expect(new Set(heights).size).toBe(1);
});

test("the handle shows on hover only and chips keep their pill on hover", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const row = rule(page, "rule2");
  const handle = row.locator(".rule-handle");
  await expect(handle).toHaveCSS("opacity", "0");
  const pill = row.locator(".pill");
  const idle = await pill.evaluate((e) => getComputedStyle(e).backgroundColor);
  await row.hover();
  await expect(handle).toHaveCSS("opacity", "1");
  const rowTint = await row.evaluate((e) => getComputedStyle(e).backgroundColor);
  const hovered = await pill.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(hovered).toBe(idle);
  expect(hovered).not.toBe(rowTint);
});

test("status sits in the Matches column and names the other rule", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rule(page, "rule1b").locator(".rule-matches")).toHaveText("Duplicate of 1");
  await expect(rule(page, "rule3b").locator(".rule-matches")).toHaveText(/^[1-9]\d*$/);
  await expect(rule(page, "rule1").locator(".rule-matches")).toHaveText(/^\d+$/);
  await expect(page.getByText("Blocked by a rule above")).toHaveCount(0);
});

test("each rule is in one place and unused rules sit behind a chevron", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const main = await page
    .locator(".rules-main [data-rule]")
    .evaluateAll((e) => e.map((x) => x.getAttribute("data-rule")));
  const unused = await page
    .locator(".rules-unused [data-rule]")
    .evaluateAll((e) => e.map((x) => x.getAttribute("data-rule")));
  expect(unused).toEqual(["rule5", "rule6b"]);
  expect(main.filter((id) => unused.includes(id))).toEqual([]);
  expect((await ids(page)).length).toBe(main.length + unused.length);
  await expect(page.locator(".rules-unused summary h2")).toHaveText("Unused 2");
  await expect(page.locator(".rules-unused .rules-chevron")).toBeVisible();
  const before = await page
    .locator(".rules-chevron")
    .evaluate((e) => getComputedStyle(e).transform);
  await openUnused(page);
  await expect
    .poll(() => page.locator(".rules-chevron").evaluate((e) => getComputedStyle(e).transform))
    .not.toBe(before);
});

test("Clean up removes unused rules and Undo brings them back", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await page.getByRole("button", { name: "Clean up" }).click();
  await expect(page.getByText("Removed 2 unused rules")).toBeVisible();
  await expect(page.locator(".rules-unused")).toHaveCount(0);
  expect(await ids(page)).toEqual(before.filter((id) => id !== "rule5" && id !== "rule6b"));
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => ids(page)).toEqual(before);
});

test("Alt with the arrow keys moves a rule and shows a toast", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await rule(page, "rule2").locator(".rule-handle").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByText("Moved to 2")).toBeVisible();
  const after = await ids(page);
  expect(after.indexOf("rule2")).toBe(before.indexOf("rule2") - 1);
  await expect(rule(page, "rule2").locator(".rule-handle")).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await ids(page)).toEqual(before);
});

test("plain arrow keys on the grip move a rule and keep focus", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  const grip = rule(page, "rule2").locator(".rule-handle");
  await expect(grip).toHaveAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
  await expect(grip).toHaveAttribute("title", "Drag or use arrow keys");
  await grip.focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText("Moved to 2")).toBeVisible();
  expect((await ids(page)).indexOf("rule2")).toBe(before.indexOf("rule2") - 1);
  await expect(grip).toBeFocused();
  await page.keyboard.press("ArrowDown");
  expect(await ids(page)).toEqual(before);
});

test("the shortcut sheet lists the rule arrows on the Rules page", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet.getByRole("heading", { name: "Rules" })).toBeVisible();
  await expect(sheet).toContainText("Move rule");
});

test("dragging a row reorders the rules", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await rule(page, "rule2")
    .locator(".rule-handle")
    .dragTo(rule(page, "rule1"), { targetPosition: { x: 200, y: 4 } });
  await expect(page.getByText("Moved to 1")).toBeVisible();
  const after = await ids(page);
  expect(after.slice(0, 2)).toEqual(["rule2", "rule1"]);
  expect(after).toHaveLength(before.length);
});

test("Delete rule in the editor is muted text and gives Undo", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const before = await ids(page);
  await rule(page, "rule2").locator(".rule-when").click();
  const del = editorOf(page).getByRole("button", { name: "Delete rule" });
  const neg = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--neg").trim(),
  );
  const color = await del.evaluate((e) => getComputedStyle(e).color);
  expect(neg).not.toBe("");
  expect(color).not.toBe("rgb(196, 53, 43)");
  await del.click();
  await expect(page.getByText("Rule deleted")).toBeVisible();
  await expect(rule(page, "rule2")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => ids(page)).toEqual(before);
});

test("the editor shows only fields in use", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  const editor = editorOf(page);
  await expect(editor.getByLabel("Merchant", { exact: true })).toHaveValue("Ironworks Gym");
  await expect(editor.getByRole("button", { name: /^Amount/ })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: /^Account/ })).toHaveCount(0);
  await expect(editor.getByLabel("Rename merchant")).toHaveCount(0);
  await expect(editor.getByRole("button", { name: /^Payback for/ })).toHaveCount(0);
  await expect(editor.getByText("Tags", { exact: true })).toHaveCount(0);
  await expect(editor.getByText("Hide from spending")).toHaveCount(0);
  await expect(editor.getByText(/No change|Any amount|Any account/)).toHaveCount(0);
  await expect(editor.getByRole("button", { name: /^Add condition/ })).toBeVisible();
  await expect(editor.getByRole("button", { name: /^Add action/ })).toBeVisible();
});

test("the editor headings outrank the labels and Merchant is one row", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  const editor = editorOf(page);
  const size = (l: import("@playwright/test").Locator) =>
    l.evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize));
  const heading = await size(editor.getByRole("heading", { name: "When" }));
  const label = await size(editor.locator(".rule-field-label").first());
  expect(heading).toBeGreaterThan(label);
  const centers = await editor
    .locator(".rule-field")
    .first()
    .locator(".rule-field-body > *")
    .evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      }),
    );
  expect(centers).toHaveLength(2);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(4);
});

test("preview amounts use the signed colors and link to transactions", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule6").locator(".rule-when").click();
  const preview = editorOf(page).locator(".rule-preview");
  await expect(preview.locator(".rule-preview-count")).toHaveText("1 transaction");
  const amount = preview.locator(".rule-preview-row .num").first();
  await expect(amount).toHaveText(/^\+\$30/);
  const pos = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.className = "pos";
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  await expect(amount).toHaveCSS("color", pos);
  await expect(preview.locator("a.tx-link").first()).toHaveAttribute(
    "href",
    /#\/spending\/transactions\?tx=/,
  );
});

test("the match count is plain text", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rule(page, "rule3").locator(".rule-matches button")).toHaveCount(0);
});

test("conditions and actions are added on demand and saved", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule2").locator(".rule-when").click();
  const editor = editorOf(page);
  await pick(editor, "Merchant match", "is");
  await editor.getByLabel("Merchant", { exact: true }).fill("Bluebird Coffee");
  await pick(editor, "Add condition", "Statement");
  await editor.getByRole("textbox", { name: "Statement text" }).fill("BLUEBIRD");
  await pick(editor, "Add condition", "Amount out");
  await pick(editor, "Amount", "Between");
  await editor.getByLabel("From", { exact: true }).fill("4");
  await editor.getByLabel("To", { exact: true }).fill("9");
  await pick(editor, "Add condition", "Account");
  await pick(editor, "Account", "Example Card Co 2001");
  await expect(editor.getByRole("button", { name: /^Add condition/ })).toHaveCount(0);
  await pick(editor, "Add action", "Rename merchant");
  await editor.getByLabel("Rename merchant").fill("Bluebird");
  await pick(editor, "Add action", "Tags");
  await editor.getByRole("button", { name: "Tag trip" }).click();
  await expect(editor.getByRole("button", { name: "Remove tag trip" })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Add tag" })).toHaveCount(0);
  await editor.getByLabel("New tag").fill("errands");
  await editor.getByLabel("New tag").press("Enter");
  await expect(editor.getByRole("button", { name: "Remove tag errands" })).toBeVisible();
  await pick(editor, "Add action", "Hide from spending");
  await editor.getByRole("button", { name: "Save" }).click();
  const row = rule(page, "rule2");
  await expect(row.locator(".rule-when")).toHaveText(
    "Bluebird Coffee and statement BLUEBIRD and $4 to $9 and Example Card Co 2001",
  );
  await expect(row.locator(".rule-then")).toContainText("Rename to Bluebird");
  await expect(row.locator(".rule-then")).toContainText("Tag trip");
  await expect(row.locator(".rule-then")).toContainText("Tag errands");
  await expect(row.locator(".rule-then")).toContainText("Hide from spending");
});

test("a condition can be removed again", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule6").locator(".rule-when").click();
  const editor = editorOf(page);
  await editor.getByRole("button", { name: "Remove account" }).click();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(rule(page, "rule6").locator(".rule-when")).toHaveText("Sam Rivera");
});

test("New rule adds a rule at the top", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const count = (await ids(page)).length;
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = editorOf(page, "New rule");
  await editor.getByLabel("Merchant", { exact: true }).fill("Harbor Ramen");
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(editor.getByText("Add an action")).toHaveCount(0);
  await pick(editor, "Add action", "Category");
  await expect(editor.getByText("Choose a category")).toBeVisible();
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
  await pick(editor, "Category", "Restaurants");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(rows(page)).toHaveCount(count + 1);
  await expect(rows(page).first().locator(".rule-when")).toHaveText("Harbor Ramen");
});

test("the Matches column leaves out charges a rule above already caught", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rule(page, "rule3").locator(".rule-matches")).not.toHaveText("0");
});

test("rules work on messy live data and persist moves, deletes and undo", async ({ page }) => {
  const snapshot = demoSnapshot();
  const { mask: _mask, ...template } = snapshot.accounts[0] as (typeof snapshot.accounts)[number];
  snapshot.accounts = [
    { ...template, id: "a-ira", name: "ALEX SAMPLE ROTH IRA (...5678)", type: "investment" },
    { ...template, id: "a-venmo", name: "Personal Profile", institution: "Venmo - Personal" },
  ];
  const base = { date: "2026-12-05", pending: false, reviewed: true, notes: "", categoryId: null };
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
  await expect(page.locator("[data-rule='m1'] .rule-when")).toContainText("Venmo");
  await expect(page.locator("[data-rule='m1'] .rule-matches")).toHaveText("2");
  await expect(page.locator("[data-rule='m3'] .rule-when")).toContainText("Roth IRA");
  await expect(page.locator("[data-rule='m3'] .rule-when")).not.toContainText("(...");
  await page.locator("[data-rule='m2'] .rule-when").click();
  await page.getByRole("button", { name: "Delete rule" }).click();
  await expect.poll(() => calls.some((c) => c.startsWith("delete"))).toBe(true);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => calls.some((c) => c.startsWith("create"))).toBe(true);
  await expect
    .poll(() => calls.filter((c) => c.startsWith("order")).at(-1))
    .toContain('"ids":["m1","m3","m2b"]');
  await goTo(page, "/settings/rules");
});

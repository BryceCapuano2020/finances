import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const rows = (page: Page) => page.locator("[data-rule]");
const rule = (page: Page, id: string) => page.locator(`[data-rule='${id}']`);
const editorOf = (page: Page, name = "Edit rule") => page.getByRole("complementary", { name });
const ids = (page: Page) =>
  rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-rule")));
const newRule = async (page: Page, merchant: string) => {
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = editorOf(page, "New rule");
  await editor.getByLabel("Merchant", { exact: true }).fill(merchant);
  return editor;
};

test.use({ viewport: { width: 1440, height: 900 } });

test("the editor opens under its row and the columns stay put", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const row = rule(page, "rule3");
  const before = await row.locator(".rule-then").boundingBox();
  await row.locator(".rule-when").click();
  const editor = editorOf(page);
  await expect(editor).toBeVisible();
  const after = await row.locator(".rule-then").boundingBox();
  expect(after?.x).toBe(before?.x);
  expect(after?.width).toBe(before?.width);
  const rowBox = await row.boundingBox();
  const editorBox = await editor.boundingBox();
  expect(editorBox?.y).toBeGreaterThanOrEqual((rowBox?.y ?? 0) + (rowBox?.height ?? 0) - 1);
  await expect(editor.getByLabel("Merchant", { exact: true })).toBeFocused();
});

test("the editor works at 1024 without sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  const widths = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    win: window.innerWidth,
    when: document.querySelector("[data-rule='rule3'] .rule-when")?.getBoundingClientRect().width,
  }));
  expect(widths.doc).toBeLessThanOrEqual(widths.win);
  expect(widths.when).toBeGreaterThan(80);
});

test("truncated cells carry the full text as a title", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rule(page, "rule6").locator(".rule-when")).toHaveAttribute(
    "title",
    "Sam Rivera and Example Bank 1001",
  );
  await expect(rule(page, "rule3b").locator(".rule-then")).toHaveAttribute(
    "title",
    "Shopping, Tag work",
  );
});

test("Escape closes the editor and focus returns to the row", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  await expect(editorOf(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editorOf(page)).toHaveCount(0);
  await expect(rule(page, "rule3").locator(".rule-open")).toBeFocused();
});

test("the open rule is in the URL and survives a reload", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  await expect(page).toHaveURL(/rule=rule3/);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  await expect(editorOf(page).getByLabel("Merchant", { exact: true })).toHaveValue("Ironworks Gym");
});

test("switching rules keeps unsaved edits", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  await editorOf(page).getByLabel("Merchant", { exact: true }).fill("Harbor Gym");
  await rule(page, "rule2").locator(".rule-when").click();
  await rule(page, "rule3").locator(".rule-when").click();
  await expect(editorOf(page).getByLabel("Merchant", { exact: true })).toHaveValue("Harbor Gym");
});

test("a selected row and a hovered row look different", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  await rule(page, "rule2").hover();
  const fill = (id: string) => rule(page, id).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await fill("rule3")).not.toBe(await fill("rule2"));
});

test("dragging a rule down lands it on the drop line", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rows(page).first()).toBeVisible();
  const before = await ids(page);
  const main = await page
    .locator(".rules-main [data-rule]")
    .evaluateAll((e) => e.map((x) => x.getAttribute("data-rule")));
  const [a, b, c] = main;
  await rule(page, a ?? "")
    .locator(".rule-handle")
    .dragTo(rule(page, c ?? ""), { targetPosition: { x: 200, y: 4 } });
  await expect.poll(() => ids(page)).not.toEqual(before);
  const after = await ids(page);
  expect(after.indexOf(a ?? "")).toBe(after.indexOf(c ?? "") - 1);
  expect(after.indexOf(b ?? "")).toBeLessThan(after.indexOf(a ?? ""));
  expect(after).toHaveLength(before.length);
});

test("a drop that arrives before the drop line is drawn still moves the rule", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await expect(rows(page).first()).toBeVisible();
  const [a = "", b = "", c = "", ...rest] = await ids(page);
  // The drag starts a frame earlier, as a real one does. Dragover and drop share one task,
  // so the drop line cannot render between them.
  await page.evaluate(
    async ([from, to]) => {
      const dataTransfer = new DataTransfer();
      const source = document.querySelector(`[data-rule='${from}']`);
      const target = document.querySelector(`[data-rule='${to}']`);
      if (!source || !target) throw new Error("no rule row");
      const clientY = target.getBoundingClientRect().top + 4;
      const init = { bubbles: true, cancelable: true, dataTransfer, clientY };
      source.dispatchEvent(new DragEvent("dragstart", init));
      await new Promise((done) => requestAnimationFrame(done));
      target.dispatchEvent(new DragEvent("dragover", init));
      target.dispatchEvent(new DragEvent("drop", init));
    },
    [a, c],
  );
  await expect.poll(() => ids(page)).toEqual([b, a, c, ...rest]);
});

test("order numbers are the evaluation order, also inside Unused", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  const all = await rows(page).evaluateAll((els) =>
    els.map((e) => [e.getAttribute("data-rule"), e.querySelector(".rule-number")?.textContent]),
  );
  const order = demoSnapshot().rules.map((r, i) => [r.id, String(i + 1)]);
  expect([...all].sort()).toEqual([...order].sort());
});

test("a rule saved with no matches shows in the opened Unused group", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await newRule(page, "Nowhere Store");
  await pick(editor, "Add action", "Category");
  await pick(editor, "Category", "Restaurants");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".rules-unused[open]")).toBeVisible();
  await expect(
    page.locator(".rules-unused [data-rule]").filter({ hasText: "Nowhere Store" }),
  ).toBeVisible();
});

test("the editor match count equals the table count", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const count = (await rule(page, "rule3").locator(".rule-matches").innerText()).trim();
  await rule(page, "rule3").locator(".rule-when").click();
  await expect(editorOf(page).locator(".rule-preview-count")).toHaveText(
    new RegExp(`^${count} transaction`),
  );
});

test("a blocked rule shows 0 matches in the editor too", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule1b").locator(".rule-when").click();
  await expect(editorOf(page).locator(".rule-preview-count")).toHaveText("0 transactions");
});

test("the preview lists every match on request with cents and a plain minus", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await newRule(page, "e");
  await pick(editor, "Merchant match", "contains");
  await pick(editor, "Add action", "Hide from spending");
  const total = Number(
    (await editor.locator(".rule-preview-count").innerText()).match(/^\d+/)?.[0],
  );
  expect(total).toBeGreaterThan(6);
  await expect(editor.locator(".rule-preview-row")).toHaveCount(6);
  await editor.getByRole("button", { name: /Show all/ }).click();
  await expect(editor.locator(".rule-preview-row")).toHaveCount(total);
  const amounts = await editor.locator(".rule-preview-row .num").allTextContents();
  expect(amounts.join("")).not.toContain("−");
  expect(amounts.length).toBeGreaterThan(0);
  expect(amounts.every((a) => /^\+?\$[\d,]+$/.test(a))).toBe(true);
});

test("a category can be removed and the rule still saves with another action", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  const editor = editorOf(page);
  await pick(editor, "Add action", "Hide from spending");
  await editor.getByRole("button", { name: "Remove category" }).click();
  await expect(editor.getByText("Category", { exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(rule(page, "rule3").locator(".pill")).toHaveCount(0);
  await expect(rule(page, "rule3").locator(".rule-then")).toContainText("Hide from spending");
});

test("payback with an amount is marked and blocks Save", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await newRule(page, "Harbor Ramen");
  await pick(editor, "Add condition", "Amount out");
  await pick(editor, "Add action", "Payback for");
  await expect(editor.getByText("Choose a category")).toBeVisible();
  await pick(editor, "Payback for", "Restaurants");
  await expect(editor.getByText("Enter an amount")).toBeVisible();
  await editor.getByLabel("Value", { exact: true }).fill("20");
  await expect(editor.getByText("Needs money in, Amount is money out")).toBeVisible();
  await expect(editor.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("Account starts empty and leaves out closed accounts", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await newRule(page, "Harbor Ramen");
  await pick(editor, "Add condition", "Account");
  await expect(editor.getByText("Choose an account")).toBeVisible();
  await editor
    .getByRole("button", { name: /^Account/ })
    .last()
    .click();
  await expect(editor.locator(".menu-popover")).not.toContainText("Monarch history");
});

const saveHardwareRule = async (page: Page) => {
  await openDemo(page, "/settings/rules");
  const editor = await newRule(page, "Pine Street Hardware");
  await pick(editor, "Add action", "Category");
  await pick(editor, "Category", "Shopping");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Rule saved, 1 updated")).toBeVisible();
};
const hardwareLine = (page: Page) =>
  page
    .getByRole("row")
    .or(page.locator(".tx-row"))
    .filter({ hasText: "Pine Street Hardware" })
    .first();

test("a saved rule updates matching transactions at once", async ({ page }) => {
  await saveHardwareRule(page);
  await goTo(page, "/spending/transactions");
  await expect(hardwareLine(page)).toContainText("Shopping");
});

test("Undo on a saved rule reverts the rule and its updates", async ({ page }) => {
  await saveHardwareRule(page);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(rows(page).filter({ hasText: "Pine Street Hardware" })).toHaveCount(0);
  await goTo(page, "/spending/transactions");
  await expect(hardwareLine(page)).not.toContainText("Shopping");
});

test("live mode applies the rule on the server and Undo restores", async ({ page }) => {
  const snapshot = demoSnapshot();
  const calls: string[] = [];
  const record = (label: string, body: unknown) => async (r: import("@playwright/test").Route) => {
    calls.push(`${label} ${r.request().postData() ?? ""}`);
    await respond(200, body)(r);
  };
  const pine = snapshot.transactions.find((t) => t.merchant === "Pine Street Hardware");
  const state = (categoryId: string | null) => ({
    id: pine?.id,
    categoryId,
    merchant: "Pine Street Hardware",
  });
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": respond(200, snapshot),
    "PUT /api/rules/order": record("order", []),
    "POST /api/rules": record("create", {
      id: "made",
      criteria: { merchant: { op: "eq", value: "Pine Street Hardware" } },
      actions: { setCategoryId: "shopping" },
    }),
    "POST /api/rules/apply": record("apply", { before: [state(null)], after: [state("shopping")] }),
    "POST /api/rules/restore": record("restore", { ok: true }),
    "DELETE /api/rules/made": record("delete", {}),
  });
  const editor = await newRule(page, "Pine Street Hardware");
  await pick(editor, "Add action", "Category");
  await pick(editor, "Category", "Shopping");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Rule saved, 1 updated")).toBeVisible();
  expect(calls.some((c) => c.startsWith("apply"))).toBe(true);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => calls.some((c) => c.startsWith("restore"))).toBe(true);
  expect(calls.some((c) => c.startsWith("delete"))).toBe(true);
});

test("a rule on a disabled category still shows it in the editor", async ({ page }) => {
  const snapshot = demoSnapshot();
  snapshot.categories = snapshot.categories.map((c) =>
    c.id === "groceries" ? { ...c, disabled: true } : c,
  );
  await openLive(page, "/settings/rules", { "GET /api/snapshot": respond(200, snapshot) });
  await rule(page, "rule7").locator(".rule-when").click();
  await expect(editorOf(page).getByRole("button", { name: /^Category/ })).toContainText(
    "Groceries",
  );
});

import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const rule = (page: Page, id: string) => page.locator(`[data-rule='${id}']`);
const editorOf = (page: Page, name = "Edit rule") => page.getByRole("complementary", { name });
const startRule = async (page: Page, merchant: string) => {
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = editorOf(page, "New rule");
  await editor.getByLabel("Merchant", { exact: true }).fill(merchant);
  return editor;
};
const toast = (page: Page) => page.locator(".toast");

test("Always categorize from the editor puts the rule first and applies it", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
  await page.locator(".tx-main").first().click();
  await pick(page.locator(".drawer"), "Category", "Restaurants");
  await page.getByRole("button", { name: /Always categorize Metro Transit/ }).click();
  await expect(toast(page)).toContainText(/Rule saved, \d+ updated/);
  await goTo(page, "/settings/rules");
  const first = page.locator("[data-rule]").first();
  await expect(first).toContainText("Metro Transit");
  await expect(first.locator(".rule-number")).toHaveText("1");
  await expect(first.locator(".rule-matches")).toHaveText(/^[1-9]\d*$/);
});

test("a Venmo preview row names the person and the merchant", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await startRule(page, "Venmo");
  const row = editor.locator(".rule-preview-row").first();
  await expect(row).toContainText("Riley Chen");
  await expect(row.locator("small")).toContainText("Venmo");
});

test("Save, Cancel and Delete return focus", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await rule(page, "rule3").locator(".rule-when").click();
  await editorOf(page).getByRole("button", { name: "Save" }).click();
  await expect(rule(page, "rule3").locator(".rule-open")).toBeFocused();
  await rule(page, "rule3").locator(".rule-when").click();
  await editorOf(page).getByRole("button", { name: "Delete rule" }).click();
  await expect(page.getByRole("button", { name: "New rule" })).toBeFocused();
  await startRule(page, "Nowhere Shop");
  await editorOf(page, "New rule").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "New rule" })).toBeFocused();
});

test("Clean up clears the rule from the URL and Undo keeps the editor closed", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  await rule(page, "rule5").locator(".rule-when").click();
  await expect(page).toHaveURL(/rule=rule5/);
  await page.getByRole("button", { name: "Clean up" }).click();
  await expect(page).not.toHaveURL(/rule=/);
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(rule(page, "rule5")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Edit rule" })).toHaveCount(0);
  await expect(page.locator(".rules-unused[open]")).toBeVisible();
});

test("Amount out sits on one line with a bordered value", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await startRule(page, "Corner Cafe");
  await pick(editor, "Add condition", "Amount out");
  const line = editor.locator(".rule-field").filter({ hasText: "Amount out" });
  const boxes = await line
    .locator(".rule-field-body > *")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(boxes).toHaveLength(2);
  expect(Math.abs((boxes[0] ?? 0) - (boxes[1] ?? 0))).toBeLessThanOrEqual(4);
  const border = await line
    .getByLabel("Value")
    .evaluate((e) => Number.parseFloat(getComputedStyle(e).borderTopWidth));
  expect(border).toBeGreaterThan(0);
});

test("a new rule draft survives switching rows", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await startRule(page, "Draft Shop");
  await rule(page, "rule3").locator(".rule-when").click();
  await expect(editorOf(page)).toBeVisible();
  await page.getByRole("button", { name: "New rule" }).click();
  await expect(editorOf(page, "New rule").getByLabel("Merchant", { exact: true })).toHaveValue(
    "Draft Shop",
  );
});

test("adding a condition keeps exactly one editor mounted on every frame", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  const editor = await startRule(page, "Corner Cafe");
  await page.evaluate(() => {
    const counts: number[] = [];
    const w = window as unknown as { editorCounts: number[]; stopCounting: boolean };
    w.editorCounts = counts;
    w.stopCounting = false;
    const tick = () => {
      counts.push(document.querySelectorAll(".rules-editor").length);
      if (!w.stopCounting) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await pick(editor, "Add condition", "Amount out");
  await page.waitForTimeout(500);
  const counts = await page.evaluate(() => {
    const w = window as unknown as { editorCounts: number[]; stopCounting: boolean };
    w.stopCounting = true;
    return w.editorCounts;
  });
  expect(counts.length).toBeGreaterThan(10);
  expect(new Set(counts)).toEqual(new Set([1]));
});

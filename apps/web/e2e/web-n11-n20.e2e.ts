import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const route = "/spending/transactions";

const rowIdAt = (page: Page, index: number) =>
  page.locator(".tx-block").nth(index).getAttribute("data-tx-id");

const focusedRowId = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest("[data-tx-id]")?.getAttribute("data-tx-id"));

test.describe("web bugs N11 to N20", () => {
  test("N11: r on an already reviewed row does nothing", async ({ page }) => {
    await openDemo(page, route);
    await page.keyboard.press("j");
    await page.keyboard.press("r");
    await expect(page.getByText(/^Reviewed /)).toBeVisible();
    await page.keyboard.press("r");
    await page.waitForTimeout(300);
    await expect(page.getByText("Marked reviewed")).toHaveCount(0);
    await expect(page.getByText(/^Reviewed /)).toBeVisible();
  });

  test("N13: j and k move from the row focused with Tab", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(3).focus();
    await page.keyboard.press("j");
    expect(await focusedRowId(page)).toBe(await rowIdAt(page, 4));
    await page.locator(".tx-main").nth(6).focus();
    await page.keyboard.press("k");
    expect(await focusedRowId(page)).toBe(await rowIdAt(page, 5));
  });

  test("N15: a 60 character tag is refused with an error in the input", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    const input = page.getByLabel("Add tag");
    await input.fill("x".repeat(60));
    await input.press("Enter");
    await expect(page.locator(".tag-editor [role=alert]")).toHaveText(/30 characters/);
    await expect(page.locator(".tag-item")).toHaveCount(0);
    await input.fill("trip");
    await expect(page.locator(".tag-editor [role=alert]")).toHaveCount(0);
  });

  test("N16: a blank merchant edit resets the input", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    const input = page.locator(".drawer").getByLabel("Merchant");
    const before = await input.inputValue();
    await input.fill("   ");
    await input.blur();
    await expect(input).toHaveValue(before);
  });

  test("N18: the object page title uses the name", async ({ page }) => {
    await openDemo(page, "/spending/category/groceries");
    await expect(page).toHaveTitle(/^Groceries \| Spending \| Ingot$/);
  });

  test("N19: a plan cell edit shows Plan saved with Undo", async ({ page }) => {
    await openDemo(page, "/budget");
    // An unpaid bill, so its cell shows the plan. A paid one shows what was paid.
    const cell = page.getByRole("button", { name: "Edit plan for Streaming" });
    const label = (await cell.getAttribute("aria-label")) ?? "";
    const before = (await cell.innerText()).trim();
    await cell.click();
    await page.getByLabel(label.replace("Edit plan for", "Plan for")).fill("777");
    await page.keyboard.press("Enter");
    const toast = page.getByText("Plan saved");
    await expect(toast).toBeVisible();
    await expect(page.getByLabel(label)).toHaveText("$777");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByLabel(label)).toHaveText(before);
  });

  for (const width of [1440, 390]) {
    test(`N20: a large plan amount fits its cell at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDemo(page, "/budget");
      const cell = page.getByRole("button", { name: "Edit plan for Streaming" });
      const label = (await cell.getAttribute("aria-label")) ?? "";
      await cell.click();
      await page.getByLabel(label.replace("Edit plan for", "Plan for")).fill("500450");
      await page.keyboard.press("Enter");
      const shown = page.getByLabel(label);
      await expect(shown).toHaveText("$500,450");
      const fits = await shown.evaluate((el) => el.scrollWidth <= el.clientWidth);
      expect(fits).toBe(true);
      const fontSize = await shown.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(fontSize).toBeLessThanOrEqual(17);
      await page.screenshot({
        path: `test-results/shots/shots/webn-n20-${width}.png`,
      });
    });
  }

  test("N15: the rule editor refuses a long tag with an error", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    await page.locator('[data-rule="rule2"] .rule-when').click();
    const editor = page.getByRole("complementary", { name: "Edit rule" });
    await pick(editor, "Add action", "Tags");
    const input = editor.getByLabel("New tag");
    await input.fill("x".repeat(60));
    await input.press("Enter");
    await expect(editor.locator(".rule-tags [role=alert]")).toHaveText(/30 characters/);
    await input.fill("ok");
    await expect(editor.locator(".rule-tags [role=alert]")).toHaveCount(0);
  });
});

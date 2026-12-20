import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("every plan cell name starts with Edit plan for or Set plan for", async ({ page }) => {
  await openDemo(page, "/budget");
  const all = await page.locator("button[data-plan-for]").count();
  const named = page.locator(
    'button[aria-label^="Edit plan for "], button[aria-label^="Set plan for "]',
  );
  expect(all).toBeGreaterThan(0);
  await expect(named).toHaveCount(all);
});

for (const width of [1440, 390]) {
  test.describe(`plan cell Tab at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

    test("Tab commits and opens the next plan input with its text selected", async ({ page }) => {
      const cells = page.locator("button[data-plan-for]");
      const first = (await cells.first().getAttribute("data-plan-for")) ?? "";
      const second = (await cells.nth(1).getAttribute("data-plan-for")) ?? "";
      await cells.first().click();
      await page.getByLabel(`Plan for ${first}`).fill("123");
      await page.keyboard.press("Tab");
      await expect(page.locator("button[data-plan-for]").first()).toContainText("123");
      const next = page.getByLabel(`Plan for ${second}`);
      await expect(page.locator("input.plan-input")).toHaveCount(1);
      await expect(next).toBeFocused();
      const sel = await next.evaluate((el: HTMLInputElement) => [
        el.selectionStart,
        el.selectionEnd,
        el.value.length,
      ]);
      expect(sel[0]).toBe(0);
      expect(sel[1]).toBe(sel[2]);
    });

    test("Shift+Tab commits and opens the previous plan input", async ({ page }) => {
      const cells = page.locator("button[data-plan-for]");
      const prev = (await cells.first().getAttribute("data-plan-for")) ?? "";
      const second = (await cells.nth(1).getAttribute("data-plan-for")) ?? "";
      await cells.nth(1).click();
      await page.getByLabel(`Plan for ${second}`).fill("77");
      await page.keyboard.press("Shift+Tab");
      await expect(page.locator(`button[data-plan-for="${second}"]`)).toContainText("77");
      await expect(page.getByLabel(`Plan for ${prev}`)).toBeFocused();
      await expect(page.locator("input.plan-input")).toHaveCount(1);
    });

    test("an invalid value plus Tab keeps the input open with its error", async ({ page }) => {
      const first =
        (await page.locator("button[data-plan-for]").first().getAttribute("data-plan-for")) ?? "";
      await page.locator("button[data-plan-for]").first().click();
      await page.getByLabel(`Plan for ${first}`).fill("abc");
      await page.keyboard.press("Tab");
      await expect(page.getByLabel(`Plan for ${first}`)).toBeFocused();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.locator("input.plan-input")).toHaveCount(1);
    });
  });
}

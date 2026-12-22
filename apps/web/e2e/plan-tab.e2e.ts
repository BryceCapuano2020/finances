import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("a plan cell keeps its exact name and offers the amount as its description", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  const rent = page.getByRole("button", { name: "Edit plan for Rent", exact: true });
  await expect(rent).toBeVisible();
  await expect(rent).toHaveAccessibleDescription(/^\$[\d,]+$/);
  await expect(rent).toHaveText(/^\$[\d,]+$/);
});

for (const width of [1440, 390]) {
  test.describe(`plan cell Tab at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

    test("Tab commits and opens the next plan input with its text selected", async ({ page }) => {
      const cells = page.locator('button[aria-label^="Edit plan for "]');
      const first = ((await cells.first().getAttribute("aria-label")) ?? "").replace(
        "Edit plan for ",
        "",
      );
      await cells.first().click();
      await page.getByLabel(`Plan for ${first}`).fill("123");
      await page.keyboard.press("Tab");
      await expect(page.locator("input.plan-input")).toHaveCount(1);
      const next = page.locator("input.plan-input");
      await expect(next).toBeFocused();
      const sel = await next.evaluate((el: HTMLInputElement) => [
        el.selectionStart,
        el.selectionEnd,
        el.value.length,
      ]);
      expect(sel[0]).toBe(0);
      expect(sel[1]).toBe(sel[2]);
      // A paid bill's cell shows the charge, so read the saved plan from the reopened input.
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByLabel(`Plan for ${first}`)).toHaveValue("123");
    });

    test("Shift+Tab commits and opens the previous plan input", async ({ page }) => {
      const cells = page.locator('button[aria-label^="Edit plan for "]');
      const labels = [
        (await cells.nth(0).getAttribute("aria-label")) ?? "",
        (await cells.nth(1).getAttribute("aria-label")) ?? "",
      ].map((l) => l.replace("Edit plan for ", ""));
      await cells.nth(1).click();
      await page.getByLabel(`Plan for ${labels[1]}`).fill("77");
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByLabel(`Plan for ${labels[0]}`)).toBeFocused();
      await expect(page.locator("input.plan-input")).toHaveCount(1);
      await page.keyboard.press("Tab");
      await expect(page.getByLabel(`Plan for ${labels[1]}`)).toHaveValue("77");
    });

    test("an invalid value plus Tab keeps the input open with its error", async ({ page }) => {
      const cell = page.locator('button[aria-label^="Edit plan for "]').first();
      const first = ((await cell.getAttribute("aria-label")) ?? "").replace("Edit plan for ", "");
      await cell.click();
      await page.getByLabel(`Plan for ${first}`).fill("abc");
      await page.keyboard.press("Tab");
      await expect(page.getByLabel(`Plan for ${first}`)).toBeFocused();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.locator("input.plan-input")).toHaveCount(1);
    });
  });
}

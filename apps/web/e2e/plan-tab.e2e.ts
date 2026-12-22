import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const CATEGORY_CELLS =
  'section.card:not([aria-label="Bills"]) button[aria-label^="Edit plan for "]';

test("a plan cell keeps its exact name and offers the amount as its description", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  const cell = page.getByRole("button", { name: "Edit plan for Streaming", exact: true });
  await expect(cell).toBeVisible();
  await expect(cell).toHaveAccessibleDescription(/^\$[\d,]+$/);
  await expect(cell).toHaveText(/^\$[\d,]+$/);
});

for (const width of [1440, 390]) {
  test.describe(`plan cell Tab at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    test.beforeEach(async ({ page }) => {
      await openDemo(page, "/budget");
      await page.getByRole("button", { name: "Against plan", exact: true }).click();
    });

    test("Tab commits and opens the next plan input with its text selected", async ({ page }) => {
      const cells = page.locator(CATEGORY_CELLS);
      const first = ((await cells.first().getAttribute("aria-label")) ?? "").replace(
        "Edit plan for ",
        "",
      );
      await cells.first().click();
      await page.getByLabel(`Plan for ${first}`).fill("123");
      await page.keyboard.press("Tab");
      await expect(
        page.getByRole("button", { name: `Edit plan for ${first}`, exact: true }),
      ).toContainText("123");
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
    });

    test("Shift+Tab commits and opens the previous plan input", async ({ page }) => {
      const cells = page.locator(CATEGORY_CELLS);
      const labels = [
        (await cells.nth(0).getAttribute("aria-label")) ?? "",
        (await cells.nth(1).getAttribute("aria-label")) ?? "",
      ].map((l) => l.replace("Edit plan for ", ""));
      await cells.nth(1).click();
      await page.getByLabel(`Plan for ${labels[1]}`).fill("77");
      await page.keyboard.press("Shift+Tab");
      await expect(
        page.getByRole("button", { name: `Edit plan for ${labels[1]}`, exact: true }),
      ).toContainText("77");
      await expect(page.getByLabel(`Plan for ${labels[0]}`)).toBeFocused();
      await expect(page.locator("input.plan-input")).toHaveCount(1);
    });

    test("an invalid value plus Tab keeps the input open with its error", async ({ page }) => {
      const cell = page.locator(CATEGORY_CELLS).first();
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

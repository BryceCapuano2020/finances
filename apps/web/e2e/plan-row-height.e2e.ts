import { expect, type Locator, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

// The row's height over its padding, borders and the tallest stretch of cells that hold something.
const spareHeight = (row: Locator) =>
  row.evaluate((el) => {
    const boxes = [...el.children]
      .filter((cell) => cell.textContent !== "")
      .map((cell) => cell.getBoundingClientRect());
    const content = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top));
    const style = getComputedStyle(el);
    const chrome = [style.paddingTop, style.paddingBottom, style.borderBottomWidth]
      .map(Number.parseFloat)
      .reduce((a, b) => a + b);
    return el.getBoundingClientRect().height - chrome - content;
  });

for (const width of [390, 320]) {
  test(`rows without a plan are as tall as their content at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Restaurants", exact: true }).click();
    await page.getByText("Hide", { exact: true }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("tr", { hasText: "Restaurants" })).toContainText("Hidden");
    await goTo(page, "/budget");
    await page.getByRole("button", { name: "Against plan", exact: true }).click();
    for (const name of ["Uncategorized", "Hidden"]) {
      const row = page.locator("tbody tr.plan-row").filter({ hasText: name });
      await expect(row).toBeVisible();
      expect(await spareHeight(row), name).toBeLessThanOrEqual(1);
    }
  });
}

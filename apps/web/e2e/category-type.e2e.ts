import { expect, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

for (const width of [1440, 375]) {
  test.describe(`category type at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("changing a category's type shows the new type in the list", async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const row = (name: string) =>
        page.locator("tr", { has: page.getByRole("rowheader", { name, exact: true }) });
      await expect(row("Gym").locator(".kind")).toHaveText("Expense");
      await row("Gym").getByRole("button", { name: "Gym", exact: true }).click();
      await pick(page, "Type", "Transfer");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(row("Gym").locator(".kind")).toHaveText("Transfer");
    });

    test("the demo lists a Security deposit transfer category", async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const row = page.locator("tr", {
        has: page.getByRole("rowheader", { name: "Security deposit", exact: true }),
      });
      await expect(row.locator(".kind")).toHaveText("Transfer");
    });
  });
}

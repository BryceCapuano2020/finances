import { expect, type Page, test } from "@playwright/test";
import { openNetInDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();

const gotoRefund = async (page: Page) => {
  while (!(await card(page).locator("h2", { hasText: "Return" }).count())) {
    await page.keyboard.press("j");
  }
};

for (const [name, size] of [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 375, height: 812 }],
] as const) {
  test.describe(`held credit in review at ${name}`, () => {
    test.use({ viewport: size });

    test("shows as a review item and confirming clears it", async ({ page }) => {
      await openNetInDemo(page, "/review");
      await gotoRefund(page);
      await expect(card(page).getByRole("button", { name: /Confirm/ })).toBeVisible();
      await expect(card(page).getByRole("button", { name: /Exclude/ })).toBeVisible();
      await expect(card(page).getByRole("group", { name: "Category" })).toHaveCount(0);
      await page.keyboard.press("e");
      await expect(card(page).locator("h2", { hasText: "Return" })).toHaveCount(0);
    });
  });
}

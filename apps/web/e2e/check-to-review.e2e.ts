import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, reviewCount } from "./helpers.ts";

const LOW = "Pine Street Hardware";
const card = (page: Page) => page.locator(".rv-card").first();
const reviewLink = (page: Page, nav: string) =>
  page.getByRole("navigation", { name: nav }).getByRole("link", { name: /^Review/ });

const toLowRow = async (page: Page) => {
  for (let i = 0; i < 80 && !(await card(page).locator("h2", { hasText: LOW }).count()); i++)
    await page.keyboard.press("j");
  await expect(card(page).locator("h2")).toHaveText(LOW);
};

for (const [name, viewport, nav] of [
  ["1440", { width: 1440, height: 900 }, "Main"],
  ["390", { width: 390, height: 844 }, "Tabs"],
] as const) {
  test.describe(`low confidence rows at ${name}`, () => {
    test.use({ viewport });

    test("a low confidence row is in Review and the sidebar dot shows", async ({ page }) => {
      await openDemo(page, "/review");
      await expect(page.locator(".rv-count")).toHaveText(/\d+ to review/);
      await toLowRow(page);
      await expect(reviewLink(page, nav).locator(".room-dot")).toBeVisible();
    });

    test("confirming it removes it and it stays out", async ({ page }) => {
      await openDemo(page, "/review");
      const before = await reviewCount(page);
      await toLowRow(page);
      await page.keyboard.press("1");
      await expect(page.locator(".rv-count")).toHaveText(`${before - 1} to review`);
      await goTo(page, "/spending/transactions");
      await goTo(page, "/review");
      await expect(page.locator(".rv-count")).toHaveText(`${before - 1} to review`);
      await expect(page.locator(".rv-next, .rv-card").getByText(LOW)).toHaveCount(0);
    });

    test("Transactions shows no Check chip or wrong category tooltip", async ({ page }) => {
      await openDemo(page, "/spending/transactions");
      const row = page.locator(".tx-block", { hasText: LOW }).first();
      await expect(row).toBeVisible();
      await expect(row).not.toContainText("Check");
      await expect(page.locator(".check-mark")).toHaveCount(0);
      await expect(page.locator('[title="Category may be wrong"]')).toHaveCount(0);
    });
  });
}

import { expect, test } from "@playwright/test";
import { openDemo, openNetInDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

test("a net money in month reads +$ in the Transactions header, in the money in tone", async ({
  page,
}) => {
  await openNetInDemo(page, "/spending/transactions?cat=shopping&counted=2026-12");
  const value = page.locator('.hero-fig:has-text("Spent in") .value');
  await expect(value).toHaveText(/^\+\$/);
  await expect(value).toHaveClass(/pos/);
});

test("a spending month in the Transactions header has no sign and no money in tone", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions?cat=groceries&counted=2026-12");
  const value = page.locator('.hero-fig:has-text("Spent in") .value');
  await expect(value).toHaveText(/^\$/);
  await expect(value).not.toHaveClass(/pos/);
});

test("the merchant tip Avg month equals the merchant page average", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const block = page.locator('.tx-block[data-merchant="Corner Market"]').first();
  await block.locator(".merchant-stack").first().hover();
  const tip = page.getByRole("tooltip");
  await expect(tip.locator(".trend-avg .num")).toHaveText("$442");
});

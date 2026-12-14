import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("the Review dot never counts paybacks to link", async ({ page }) => {
  await openDemo(page, "/spending");
  const review = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /^Review/ });
  await expect(review.locator(".room-dot")).toBeVisible();
  await expect(review).not.toContainText(/payback/i);
  await review.click();
  await expect(page.getByText(/Payback (for|from)/)).toHaveCount(0);
});

test("transaction rows show no payback suggestion", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await expect(page.locator(".tx-block").first()).toBeVisible();
  await expect(page.locator(".tx-suggest")).toHaveCount(0);
  await expect(page.getByText(/Payback (for|from)/)).toHaveCount(0);
  await expect(page.locator('[data-tx-id="t-dinner"]')).not.toContainText("Paid back");
});

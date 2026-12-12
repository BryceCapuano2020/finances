import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("the banner never counts paybacks to link", async ({ page }) => {
  await openDemo(page, "/spending");
  await expect(page.locator(".banner-labels")).toContainText("to review");
  await expect(page.locator(".banner-labels")).not.toContainText(/payback/i);
});

test("transaction rows show no payback suggestion", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await expect(page.locator(".tx-block").first()).toBeVisible();
  await expect(page.locator(".tx-suggest")).toHaveCount(0);
  await expect(page.getByText(/Payback (for|from)/)).toHaveCount(0);
  await expect(page.locator('[data-tx-id="t-dinner"]')).not.toContainText("Paid back");
});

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

test("p in Review still links a payback by hand", async ({ page }) => {
  await openDemo(page, "/review");
  const card = page.locator(".rv-card").first();
  while (!(await card.getByRole("button", { name: /Payback/ }).count())) {
    await page.keyboard.press("j");
  }
  await page.keyboard.press("p");
  await expect(page.getByRole("dialog", { name: "Link payback" })).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
});

import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("quick j presses with the panel open each move one row", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main").first().click();
  await expect(page.locator(".drawer")).toBeVisible();
  const fourth = await page.locator("[data-tx-id]").nth(3).getAttribute("data-tx-id");
  for (let i = 0; i < 3; i++) await page.keyboard.press("j");
  await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", fourth ?? "");
  await expect(page).toHaveURL(new RegExp(`[?&]tx=${fourth}(&|$)`));
});

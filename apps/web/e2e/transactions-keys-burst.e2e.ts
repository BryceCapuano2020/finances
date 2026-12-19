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

test("twelve j presses 30 ms apart select rows 1 to 12 in order", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-main").first().click();
  await expect(page.locator(".drawer")).toBeVisible();
  const ids = await page
    .locator("[data-tx-id]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id")));
  const seen: number[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("j");
    await page.waitForTimeout(30);
    const id = await page.locator(".tx-block.sel").getAttribute("data-tx-id");
    seen.push(ids.indexOf(id));
  }
  expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

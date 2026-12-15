import { expect, test } from "@playwright/test";

test("gate canary page loads", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).toBeVisible();
});

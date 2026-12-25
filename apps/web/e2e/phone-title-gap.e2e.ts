import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

for (const width of [390, 375]) {
  test(`the Transactions title starts clear of the tabs above it at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openDemo(page, "/spending/transactions");
    await expect
      .poll(async () => {
        const tabs = await page.locator(".roomhead .segmented").boundingBox();
        const title = await page.locator("main h1").boundingBox();
        return tabs && title ? title.y - (tabs.y + tabs.height) : null;
      })
      .toBeGreaterThanOrEqual(8);
  });
}

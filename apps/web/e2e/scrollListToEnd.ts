import type { Page } from "@playwright/test";

export const scrollListToEnd = async (page: Page) => {
  let last = -1;
  let steady = 0;
  while (steady < 3) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(100);
    const count = await page.locator(".tx-block").count();
    steady = count === last ? steady + 1 : 0;
    last = count;
  }
};

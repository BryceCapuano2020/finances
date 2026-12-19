import { expect, type Page } from "@playwright/test";

// The list grows while its grow sentinel is mounted, and the sentinel goes away once every
// row is rendered. Each step scrolls down, then waits for the sentinel to leave or for more
// rows to appear. It waits on that app state, not on a fixed time, so load only slows it.
export const scrollListToEnd = async (page: Page) => {
  const sentinel = page.locator("[data-grow-sentinel]");
  const rows = page.locator(".tx-block");
  while ((await sentinel.count()) > 0) {
    const before = await rows.count();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect
      .poll(async () => (await sentinel.count()) === 0 || (await rows.count()) > before, {
        timeout: 15_000,
      })
      .toBe(true);
  }
};

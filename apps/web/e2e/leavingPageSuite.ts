import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

// Leaving a page aborts its downloads. The old page must not answer that by reloading itself,
// which cancels the navigation. Only WebKit reports the abort, so these also run there.
const opensLive = async (page: Page) => {
  await openLive(page, "/budget");
  await expect(page.locator("main h1")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
};

export const defineLeavingPageTests = (browser: string) => {
  test(`${browser}: leaving a live page that is still loading stays on the new page`, async ({
    page,
  }) => {
    for (let i = 0; i < 10; i++) await opensLive(page);
  });

  test(`${browser}: leaving a demo page that is still loading opens the live app`, async ({
    page,
  }) => {
    for (let i = 0; i < 10; i++) {
      await openDemo(page, "/budget");
      await opensLive(page);
    }
  });

  test(`${browser}: a download that fails while the page is being left does not reload it`, async ({
    page,
  }) => {
    await openDemo(page, "/budget");
    const reloaded = await page.evaluate(() => {
      window.dispatchEvent(new Event("beforeunload"));
      window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
      return sessionStorage.getItem("finances-reloaded");
    });
    expect(reloaded).toBeNull();
  });
};

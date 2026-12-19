import type { Page } from "@playwright/test";

/** Scrolls to the bottom and waits for the page to run its frames and go idle, no timer. */
const scrollAndSettle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        window.scrollTo(0, document.body.scrollHeight);
        const idle = () =>
          "requestIdleCallback" in window ? requestIdleCallback(() => done()) : done();
        requestAnimationFrame(() => requestAnimationFrame(idle));
      }),
  );

export const scrollListToEnd = async (page: Page) => {
  let last = -1;
  let steady = 0;
  while (steady < 3) {
    await scrollAndSettle(page);
    const count = await page.locator(".tx-block").count();
    steady = count === last ? steady + 1 : 0;
    last = count;
  }
};

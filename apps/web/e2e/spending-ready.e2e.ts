import { expect, test } from "@playwright/test";

const FIGURES = [".hero-number", ".calendar", ".breakdown", ".year-section"];

// The page reports ready when the room heading shows. Every figure on Spending must be there by then.
test("Spending has its hero, calendar, breakdown and year when the heading first shows", async ({
  page,
}) => {
  await page.addInitScript((selectors: string[]) => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector("main h1")) return;
      watch.disconnect();
      (window as unknown as { atHeading: string[] }).atHeading = selectors.filter(
        (s) => !document.querySelector(s),
      );
    });
    watch.observe(document, { childList: true, subtree: true });
  }, FIGURES);
  await page.goto("/?demo#/spending");
  await page.locator("main h1").waitFor();
  const missing = await page.evaluate(
    () => (window as unknown as { atHeading: string[] }).atHeading,
  );
  expect(missing).toEqual([]);
});

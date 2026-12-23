import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card:not(.leaving)").first();
const confirm = (page: Page) => card(page).getByRole("button", { name: /Confirm/ });
const done = (page: Page) => page.locator(".rv-progress .done");

// Holds each new card mid-enter, so the second click lands before it has settled. The page
// reports when the card's animations have finished, which is the state the screen waits for.
const slowEnter = (page: Page) =>
  page.addStyleTag({ content: ".rv-card { animation-duration: 3s !important; }" });
const settled = (page: Page) =>
  expect
    .poll(() =>
      card(page).evaluate((el) => el.getAnimations().every((a) => a.playState === "finished")),
    )
    .toBe(true);

// A second click that comes once the new card's enter animation is past the old re-tap window, so
// only the settle rule can stop it. The wait reads the card's animation clock, not a timer.
const PAST_RETAP_MS = 650;
const afterRetapWindow = (page: Page) =>
  expect
    .poll(() =>
      card(page).evaluate(
        (el, gap) => el.getAnimations().some((a) => Number(a.currentTime) > gap),
        PAST_RETAP_MS,
      ),
    )
    .toBe(true);

const sizes = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];

export const defineReviewSettleTests = () => {
  for (const size of sizes) {
    test.describe(`Review ignores clicks until the next card settles at ${size.name}`, () => {
      test.use({ hasTouch: size.width < 800 });
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await openDemo(page, "/review");
        await slowEnter(page);
      });

      test("a second click on the same spot changes one row", async ({ page }) => {
        const box = await confirm(page).boundingBox();
        if (!box) throw new Error("no Confirm box");
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const tap = () =>
          size.width < 800 ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y);
        await tap();
        await expect(done(page)).toHaveCount(1);
        const hit = await page.evaluate(
          ({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.dataset.action,
          at,
        );
        expect(hit).toBe("review.confirm");
        await afterRetapWindow(page);
        await tap();
        await tap();
        await settled(page);
        await expect(done(page)).toHaveCount(1);
        await expect(page.locator(".toast")).toHaveCount(1);
      });

      // Both clicks run inside the page, so the gap between them is the one named here and not the
      // test runner's speed. The card enters at once, so only the re-tap window can stop the second.
      for (const gapMs of [150, 250]) {
        test(`a second click ${gapMs} ms later on a settled card changes one row`, async ({
          page,
        }) => {
          await page.addStyleTag({ content: ".rv-card { animation-duration: 1ms !important; }" });
          await confirm(page).evaluate(async (first, gap) => {
            const frame = () => new Promise((next) => requestAnimationFrame(next));
            const at = performance.now();
            first.click();
            await frame();
            const next = document.querySelector(".rv-card:not(.leaving)");
            await Promise.all(next?.getAnimations().map((a) => a.finished) ?? []);
            await new Promise((turn) => setTimeout(turn));
            while (performance.now() - at < gap);
            document
              .querySelector<HTMLElement>('.rv-card:not(.leaving) [data-action="review.confirm"]')
              ?.click();
          }, gapMs);
          await expect(done(page)).toHaveCount(1);
          await expect(page.locator(".toast")).toHaveCount(1);
        });
      }

      test("a click after the card settles acts on it", async ({ page }) => {
        await confirm(page).click();
        await expect(done(page)).toHaveCount(1);
        await settled(page);
        await confirm(page).click();
        await expect(done(page)).toHaveCount(2);
      });
    });
  }
};

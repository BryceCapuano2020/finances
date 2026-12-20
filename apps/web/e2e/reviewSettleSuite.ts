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

// A second click that comes past the re-tap window of the old guard, so only the settle rule can
// stop it. The page compares its own clock with the first click's time stamp.
const PAST_RETAP_MS = 650;
const afterRetapWindow = async (page: Page) => {
  await page.waitForFunction((gap) => {
    const w = window as unknown as { __firstClick?: number };
    return w.__firstClick !== undefined && performance.now() - w.__firstClick > gap;
  }, PAST_RETAP_MS);
};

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
        await page.evaluate(() =>
          document.addEventListener(
            "click",
            (e) => {
              (window as unknown as { __firstClick?: number }).__firstClick ??= e.timeStamp;
            },
            true,
          ),
        );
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

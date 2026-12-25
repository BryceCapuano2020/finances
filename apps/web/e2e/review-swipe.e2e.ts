import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { defineReviewSwipeTests } from "./reviewSwipeSuite.ts";

defineReviewSwipeTests();

const touchDrag = async (page: Page, from: { x: number; y: number }, dx: number, dy: number) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", step: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: from.x + dx * step, y: from.y + dy * step }],
    });
  await send("touchStart", 0);
  for (let i = 1; i <= 10; i++) await send("touchMove", i / 10);
  await send("touchEnd", 1);
};

test.describe("real touch", () => {
  const start = async (page: Page, target: string) => {
    await openDemo(page, "/review");
    const box = await page.locator(target).first().boundingBox();
    if (!box) throw new Error("nothing to touch");
    return { x: box.x + 10, y: box.y + box.height / 2 };
  };

  test("a swipe that starts on Exclude confirms and excludes nothing", async ({ page }) => {
    const at = await start(page, ".rv-card [data-action='review.exclude']");
    await touchDrag(page, at, 220, 0);
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
    await expect(page.locator(".toast")).toHaveCount(1);
    await expect(page.locator(".toast")).toContainText("Confirmed");
  });

  test("a vertical drag on the card scrolls the page and confirms nothing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    const at = await start(page, ".rv-card h2");
    await touchDrag(page, at, 4, -150);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.locator(".rv-progress .done")).toHaveCount(0);
  });
});

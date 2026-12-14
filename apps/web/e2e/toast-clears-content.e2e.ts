import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const GAP = 16;

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height + GAP &&
  b.y < a.y + a.height;

const clearAtBottom = async (page: Page) => {
  await openDemo(page, "/review");
  await page.keyboard.press("x");
  await expect(page.locator(".toast")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  const toast = await page.locator(".toast").boundingBox();
  if (!toast) throw new Error("toast missing");
  expect(await page.locator(".rv-queue-row, .rv-foot button").count()).toBeGreaterThan(0);
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((el) => el.children.length === 0 && el.textContent?.trim())
      .map((el) => el.getBoundingClientRect().toJSON()),
  );
  for (const box of boxes) expect(overlaps(toast, box)).toBe(false);
};

for (const [width, height] of [
  [1024, 700],
  [1024, 768],
  [1024, 900],
  [1024, 1000],
  [375, 667],
  [375, 812],
] as const) {
  test(`toast covers no content at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await clearAtBottom(page);
  });
}

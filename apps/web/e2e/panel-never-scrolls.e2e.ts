import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const sizes = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
];

for (const viewport of sizes) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("opening a transaction never scrolls the page and the panel fits the screen", async ({
      page,
    }) => {
      await openDemo(page, "/spending/transactions");
      const rows = page.locator(".tx-main");
      const visible = await rows.evaluateAll(
        (els, h) =>
          els.reduce((last, el, i) => (el.getBoundingClientRect().bottom <= h ? i : last), 0),
        viewport.height,
      );
      const indexes = [...Array.from({ length: 10 }, (_, i) => i), visible];
      for (const index of new Set(indexes)) {
        await rows.nth(index).scrollIntoViewIfNeeded();
        const before = await page.evaluate(() => window.scrollY);
        await rows.nth(index).click();
        const drawer = page.locator(".drawer");
        await expect(drawer).toBeVisible();
        await page.waitForTimeout(250);
        expect(await page.evaluate(() => window.scrollY), `row ${index + 1}`).toBe(before);
        const box = await drawer.boundingBox();
        expect(box?.y ?? -1, `row ${index + 1} top`).toBeGreaterThanOrEqual(0);
        expect((box?.y ?? 0) + (box?.height ?? 0), `row ${index + 1} bottom`).toBeLessThanOrEqual(
          viewport.height,
        );
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
      }
    });
  });
}

import { expect, test } from "@playwright/test";
import { openDemo, ROUTES } from "./helpers.ts";

for (const width of [1280, 390, 375]) {
  test.describe(`routes at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });
    for (const route of ROUTES) {
      test(`${route} loads cleanly`, async ({ page }) => {
        const errors: string[] = [];
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        page.on("pageerror", (e) => errors.push(e.message));
        await openDemo(page, route);
        await page.waitForTimeout(150);
        expect(errors).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

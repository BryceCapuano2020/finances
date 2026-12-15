import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const SIZES = [
  { name: "1440", width: 1440, height: 900 },
  { name: "375", width: 375, height: 812 },
];
const DAYS = [
  { name: "past", at: 0.2, rows: ["Spent", "Avg to date", "Difference"] },
  { name: "future", at: 0.9, rows: ["Projected", "Avg to date"] },
];

for (const size of SIZES) {
  test.describe(`spending tooltip at ${size.name}`, () => {
    test.use({
      viewport: { width: size.width, height: size.height },
    });
    for (const day of DAYS) {
      test(`hugs its rows and clears the hovered point on a ${day.name} day`, async ({
        page,
      }) => {
        await openDemo(page, "/spending");
        const plot = page.locator(".spend-plot");
        await plot.scrollIntoViewIfNeeded();
        const box = (await plot.boundingBox())!;
        const x = box.x + box.width * day.at;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        const tip = page.getByTestId("spend-tip");
        await expect(tip).toBeVisible();
        await expect(tip.locator(".spend-tip-row span")).toHaveText(day.rows);
        const tipBox = (await tip.boundingBox())!;
        const dot = (await page.locator(".spend-hover-dot").boundingBox())!;
        const apart =
          tipBox.x + tipBox.width <= dot.x ||
          dot.x + dot.width <= tipBox.x ||
          tipBox.y + tipBox.height <= dot.y ||
          dot.y + dot.height <= tipBox.y;
        expect(apart).toBe(true);
        const content = await tip.evaluate((el) => {
          const style = getComputedStyle(el);
          const first = el.firstElementChild!.getBoundingClientRect();
          const last = el.lastElementChild!.getBoundingClientRect();
          const kids = last.bottom - first.top;
          return (
            kids +
            parseFloat(style.paddingTop) +
            parseFloat(style.paddingBottom) +
            2
          );
        });
        expect(tipBox.height).toBeLessThanOrEqual(content);
      });
    }
  });
}

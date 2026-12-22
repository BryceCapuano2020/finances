import { DEMO_TODAY } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openDemo, openNetInDemo } from "./helpers.ts";

test("period controls do not overlap at 1024px", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await openNetInDemo(page, `/spending?p=month:${DEMO_TODAY.slice(0, 7)}-01`);
  const boxes = await page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const day = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Day",
    );
    const next = document.querySelector('[aria-label="Next period"]');
    return { day: box(day!).toJSON(), next: box(next!).toJSON() };
  });
  const { day, next } = boxes;
  const overlap =
    next.left < day.right &&
    day.left < next.right &&
    next.top < day.bottom &&
    day.top < next.bottom;
  expect(overlap, JSON.stringify(boxes)).toBe(false);
});

for (const width of [320, 375, 390]) {
  test(`calendar cells fit inside the calendar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await openDemo(page, "/spending");
    const bad = await page.evaluate(() => {
      const cal = document.querySelector(".calendar")!.getBoundingClientRect();
      return [...document.querySelectorAll(".cal-day")].filter(
        (d) => d.getBoundingClientRect().right > cal.right + 1,
      ).length;
    });
    expect(bad).toBe(0);
  });
}

test("calendar amounts are not clipped at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openDemo(page, "/spending");
  const clipped = await page.evaluate(() => {
    const out: string[] = [];
    for (const day of document.querySelectorAll(".cal-day")) {
      const cell = day.getBoundingClientRect();
      for (const el of day.querySelectorAll(".cal-amt")) {
        const range = document.createRange();
        range.selectNodeContents(el);
        if (range.getBoundingClientRect().right > cell.right + 0.5) out.push(el.textContent ?? "");
      }
    }
    return out;
  });
  expect(clipped).toEqual([]);
});

test("top nav is not clipped at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openDemo(page, "/spending");
  const nav = page.locator("nav.segmented").first();
  const m = await nav.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
});

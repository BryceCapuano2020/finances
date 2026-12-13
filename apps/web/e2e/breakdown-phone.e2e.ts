import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 375, height: 812 } });

test("breakdown names are left-aligned and bars show at phone width", async ({ page }) => {
  await openDemo(page, "/spending");
  const rows = page.locator(".breakdown li");
  await rows.first().scrollIntoViewIfNeeded();
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const align = await row.locator(".name").evaluate((el) => getComputedStyle(el).textAlign);
    expect(["left", "start"]).toContain(align);
    const name = await row.locator(".name").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.firstChild ?? el);
      return range.getBoundingClientRect().left - el.getBoundingClientRect().left;
    });
    expect(name).toBeLessThan(2);
    if (await row.locator(".amount.pos").count()) continue;
    const bar = await row.locator(".bar-fill").boundingBox();
    expect(bar?.width ?? 0).toBeGreaterThan(0);
  }
  const lefts = await rows
    .locator(".name")
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
});

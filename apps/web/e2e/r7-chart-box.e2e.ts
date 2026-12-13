import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("the Spending chart stays inside its box with flexible below $0", async ({ page }) => {
  await openDemo(page, "/spending");
  const chart = page.locator(".spend-plot");
  await expect(chart.locator("path.spend-line")).toHaveCount(1);
  expect(await chart.locator(".spend-line").evaluate((el) => el.getAttribute("d"))).toMatch(/\d/);
  const ys = await chart.locator("svg path").evaluateAll((paths) =>
    paths.flatMap((p) => {
      const nums = (p.getAttribute("d") ?? "").match(/-?\d+(\.\d+)?/g) ?? [];
      return nums.filter((_, i) => i % 2 === 1).map(Number);
    }),
  );
  expect(ys.length).toBeGreaterThan(4);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  await expect(chart.locator("svg [clip-path]").first()).toBeVisible();
});

test("nothing the chart draws catches clicks below it", async ({ page }) => {
  await openDemo(page, "/spending");
  const hit = await page.evaluate(() => {
    const box = document.querySelector(".spend-plot")?.getBoundingClientRect();
    if (!box) return "missing";
    const el = document.elementFromPoint(box.left + box.width / 2, box.bottom + 40);
    return el?.closest("svg.spend-plot, .spend-plot svg") ? "chart" : "other";
  });
  expect(hit).toBe("other");
});

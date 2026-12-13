import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');

const boxes = async (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }),
  );

for (const width of [1440, 375]) {
  test.describe(`anchored charts at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("hero chart has a $0 tick, a Today label, the spent figure and named end labels", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      await expect(hero(page).locator(".spend-ytick").filter({ hasText: /^\$0$/ })).toBeVisible();
      await expect(hero(page).locator(".spend-xtick").first()).toBeVisible();
      await expect(hero(page).locator(".spend-partial")).toContainText("Today");
      await expect(hero(page).locator(".spend-spent")).toContainText(/^Spent [-+]?\$/);
      const ends = hero(page).locator(".spend-end");
      await expect(ends.filter({ hasText: "Projected" })).toContainText("$");
      await expect(ends.filter({ hasText: "Avg month" })).toContainText("$");
    });

    test("end labels never overlap", async ({ page }) => {
      await openDemo(page, "/spending");
      const rects = (await boxes(page, 'section[aria-label="Spending pace"] .spend-end')).sort(
        (a, b) => a.top - b.top,
      );
      expect(rects.length).toBeGreaterThan(1);
      rects.slice(1).forEach((r, i) => {
        expect(r.top).toBeGreaterThanOrEqual((rects[i]?.bottom ?? 0) - 1);
      });
    });

    test("net worth chart names its end labels", async ({ page }) => {
      await openDemo(page, "/wealth");
      const tags = page.locator('[aria-label="Net worth"] .hchart-end');
      await expect(tags.first()).toContainText("Net worth");
      await expect(tags.first()).toContainText("$");
      await expect(page.locator('[aria-label="Net worth"] .hchart-fill')).toHaveCount(1);
    });

    test("charts fit the data and each end tag shows its own series", async ({ page }) => {
      await openDemo(page, "/wealth");
      const nw = page.locator('[aria-label="Net worth"] .hchart');
      await expect(nw.locator(".hchart-text").filter({ hasText: /^\$0$/ })).toHaveCount(0);
      const inv = page.locator('[aria-label="Investment performance"] .hchart');
      await expect(inv.locator(".hchart-text").filter({ hasText: /^\$0$/ })).toHaveCount(0);
      const values = await inv.locator(".hchart-end-value").allTextContents();
      expect(values).toHaveLength(2);
      expect(new Set(values).size).toBe(2);
    });
  });
}

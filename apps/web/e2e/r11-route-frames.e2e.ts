import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const MAX_SHIFT = 0.005;

const watchShift = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        w.__shift += (entry as unknown as { value: number }).value;
    }).observe({ type: "layout-shift", buffered: false });
  });

const shift = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve((window as unknown as { __shift: number }).__shift)),
        ),
      ),
  );

const recordHeights = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __frames: { h1: string; height: number; shown: boolean }[] };
    w.__frames = [];
    const tick = () => {
      const h1 = document.querySelector("main h1:not(.route-ghost h1)");
      const hidden = !!h1?.closest(".route-slot[data-hold]");
      w.__frames.push({
        h1: h1?.textContent ?? "",
        height: document.querySelector("main")?.getBoundingClientRect().height ?? 0,
        shown: !hidden,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

const frames = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __frames: { h1: string; height: number; shown: boolean }[] })
        .__frames,
  );

const MOVES: [string, string, string][] = [
  ["/budget", "/wealth", "Wealth"],
  ["/settings/display", "/settings/agents", "Agents"],
  ["/settings/connections", "/settings/activity", "Activity"],
];

test.describe("route frames", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const [from, to, title] of MOVES) {
    test(`${from} to ${to} does not shift layout`, async ({ page }) => {
      await openDemo(page, from);
      await page.waitForTimeout(300);
      await watchShift(page);
      await recordHeights(page);
      await goTo(page, to);
      await expect(page.locator("main h1", { hasText: title })).toBeVisible();
      await page.waitForTimeout(600);
      expect(await shift(page)).toBeLessThan(MAX_SHIFT);
      const seen = (await frames(page)).filter((f) => f.shown && f.h1.includes(title));
      const settled = seen[seen.length - 1]?.height ?? 0;
      for (const f of seen) expect(Math.abs(f.height - settled)).toBeLessThan(2);
    });
  }

  test("every route change fades the new screen in", async ({ page }) => {
    await openDemo(page, "/budget");
    await page.evaluate(() => {
      const w = window as unknown as { __faded: number };
      w.__faded = 0;
      new MutationObserver((records) => {
        for (const r of records)
          if ((r.target as HTMLElement).classList?.contains("route-in")) w.__faded += 1;
      }).observe(document.querySelector("main") as Element, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
      });
    });
    await goTo(page, "/wealth");
    await expect(page.locator("main h1", { hasText: "Wealth" })).toBeVisible();
    await goTo(page, "/budget");
    await expect(page.locator("main h1")).not.toHaveText("Wealth");
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(() => (window as unknown as { __faded: number }).__faded),
    ).toBeGreaterThanOrEqual(2);
  });

  test("a held route keeps main headings unique", async ({ page }) => {
    await openDemo(page, "/settings/display");
    await page.evaluate(() => {
      const w = window as unknown as { __max: number };
      w.__max = 0;
      const tick = () => {
        w.__max = Math.max(w.__max, document.querySelectorAll("main h1").length);
        requestAnimationFrame(tick);
      };
      tick();
      window.location.hash = "/settings/agents";
    });
    await expect(page.locator("main h1")).toHaveText("Agents");
    expect(await page.evaluate(() => (window as unknown as { __max: number }).__max)).toBe(1);
  });

  test("a cold load shows the page frame before data arrives", async ({ page }) => {
    await page.route("**/assets/fixtures*", async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await page.goto("/?demo#/spending");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    expect(await page.locator("main .skeleton").count()).toBe(1);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.locator("main .skeleton")).toHaveCount(0);
  });
});

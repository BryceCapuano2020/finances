import { expect, type Page, test } from "@playwright/test";
import { openDemo, openNetInDemo } from "./helpers";

type Box = { l: number; t: number; r: number; b: number };

const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

const box = (page: Page, selector: string, text?: string): Promise<Box> =>
  page.evaluate(
    ([sel, txt]) => {
      const els = [...document.querySelectorAll(sel!)];
      const el = txt ? els.find((e) => e.textContent?.trim() === txt) : els[0];
      const r = el!.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    },
    [selector, text] as const,
  );

test.describe("overview fit at 1024", () => {
  test.use({ viewport: { width: 1024, height: 900 } });
  test("Next period does not overlap the Day button (#525)", async ({ page }) => {
    await openNetInDemo(page, "/spending?p=month:2030-12-01");
    const next = await box(page, '[aria-label="Next period"]');
    const day = await box(page, ".period-kinds button", "Day");
    expect(overlaps(next, day), JSON.stringify({ next, day })).toBe(false);
  });
});

test.describe("overview fit at 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test("week title stays between the arrows (#526)", async ({ page }) => {
    await openDemo(page, "/spending?p=week:2030-12-30");
    const { textRight, nextLeft, prevRight, textLeft } = await page.evaluate(() => {
      const h1 = document.querySelector(".period-stepper h1")!;
      const range = document.createRange();
      range.selectNodeContents(h1);
      const t = range.getBoundingClientRect();
      const n = document
        .querySelector('.period-stepper [aria-label="Next period"]')!
        .getBoundingClientRect();
      const p = document
        .querySelector('.period-stepper [aria-label="Previous period"]')!
        .getBoundingClientRect();
      return { textRight: t.right, textLeft: t.left, nextLeft: n.left, prevRight: p.right };
    });
    expect(textRight).toBeLessThanOrEqual(nextLeft);
    expect(textLeft).toBeGreaterThanOrEqual(prevRight);
  });
});

for (const width of [320, 375, 390]) {
  test.describe(`overview fit at ${width}`, () => {
    test.use({ viewport: { width, height: 700 } });
    test("calendar cells fit inside the calendar (#527)", async ({ page }) => {
      await openDemo(page, "/spending");
      const bad = await page.evaluate(() => {
        const c = document.querySelector(".calendar")!.getBoundingClientRect();
        return [...document.querySelectorAll(".cal-day")].filter(
          (d) => d.getBoundingClientRect().right > c.right + 1,
        ).length;
      });
      expect(bad).toBe(0);
      const scroll = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(scroll).toBe(true);
    });
  });
}

test.describe("overview fit at 320", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });
  test("Net worth chip does not overlap To review in Day view (#528)", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Day", exact: true }).first().tap();
    await page.waitForTimeout(300);
    const overlap = await page.evaluate(() => {
      const chip = document.querySelector(".nw-chip")!.getBoundingClientRect();
      const review = [...document.querySelectorAll(".hero-fig")]
        .find((el) => el.textContent?.includes("To review"))!
        .getBoundingClientRect();
      return !(
        chip.right <= review.left ||
        chip.left >= review.right ||
        chip.bottom <= review.top ||
        chip.top >= review.bottom
      );
    });
    expect(overlap).toBe(false);
  });

  test("top nav is not clipped (#529)", async ({ page }) => {
    await openDemo(page, "/spending");
    const m = await page
      .locator("nav.segmented")
      .first()
      .evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.cw);
  });

  test("All categories stays on one line (#607)", async ({ page }) => {
    await openDemo(page, "/spending");
    const lines = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(".breakdown .more-link")!);
      return range.getClientRects().length;
    });
    expect(lines).toBe(1);
  });

  test("Breakdown total is 17px/600 (#607)", async ({ page }) => {
    await openDemo(page, "/spending");
    const s = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".breakdown .total")!);
      return { size: cs.fontSize, weight: cs.fontWeight };
    });
    expect(s).toEqual({ size: "17px", weight: "600" });
  });

  test("calendar amounts stay inside their cells (#607)", async ({ page }) => {
    await openDemo(page, "/spending");
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll(".cal-day")].flatMap((d) => {
        const c = d.getBoundingClientRect();
        return [...d.querySelectorAll(".cal-amt")]
          .filter((a) => {
            const r = a.getBoundingClientRect();
            return r.right > c.right + 0.5 || a.scrollWidth > a.clientWidth + 0.5;
          })
          .map((a) => `${d.getAttribute("aria-label")}: ${a.textContent}`);
      }),
    );
    expect(bad).toEqual([]);
  });
});

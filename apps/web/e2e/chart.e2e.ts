import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const DAY = 86_400_000;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;

const geometry = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('[aria-label="Net worth"] .hchart svg');
    if (!svg) throw new Error("no chart");
    const grid = svg.querySelector<SVGLineElement>(".hchart-grid");
    const rect = svg.getBoundingClientRect();
    const plotWidth = Number(grid?.getAttribute("x2"));
    const marginLeft = Number(svg.getAttribute("data-margin-left"));
    return {
      from: svg.dataset.from ?? "",
      to: svg.dataset.to ?? "",
      left: rect.left,
      width: rect.width,
      plotWidth,
      marginLeft,
    };
  });

const verticesOf = (page: Page) =>
  page.evaluate(() => {
    const d =
      document.querySelector('[aria-label="Net worth"] .hchart-line')?.getAttribute("d") ?? "";
    return [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  });

for (const route of ["/spending?view=networth", "/wealth"]) {
  test.describe(`net worth chart on ${route}`, () => {
    test.beforeEach(async ({ page }) => openDemo(page, route));

    test("hover snaps to the nearest date and the dot sits on the line", async ({ page }) => {
      const g = await geometry(page);
      const span = days(g.from, g.to);
      await page.locator('[aria-label="Net worth"] .hchart svg').scrollIntoViewIfNeeded();
      const box = (await page.locator('[aria-label="Net worth"] .hchart svg').boundingBox())!;
      for (const f of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        const x = g.left + g.marginLeft + f * g.plotWidth;
        await page.mouse.move(x, box.y + 60);
        const tip = page.locator('[aria-label="Net worth"] .hchart-tip');
        await expect(tip).toBeVisible();
        const date = (await tip.getAttribute("data-date"))!;
        const expected = Math.round(f * span);
        expect(Math.abs(days(g.from, date) - expected)).toBeLessThanOrEqual(1);

        const gap = await page.evaluate(() => {
          const dot = document.querySelector<SVGCircleElement>(
            '[aria-label="Net worth"] .hchart-dot',
          );
          const line = document.querySelector<SVGPathElement>(
            '[aria-label="Net worth"] .hchart-line',
          );
          if (!dot || !line) throw new Error("missing");
          const ctm = line.getScreenCTM();
          const c = dot.getBoundingClientRect();
          const cx = c.left + c.width / 2;
          const cy = c.top + c.height / 2;
          const len = line.getTotalLength();
          let best = Number.POSITIVE_INFINITY;
          for (let i = 0; i <= 4000; i++) {
            const p = line.getPointAtLength((i / 4000) * len);
            const sx = p.x * (ctm?.a ?? 1) + (ctm?.e ?? 0);
            const sy = p.y * (ctm?.d ?? 1) + (ctm?.f ?? 0);
            best = Math.min(best, Math.hypot(sx - cx, sy - cy));
          }
          return best;
        });
        expect(gap).toBeLessThanOrEqual(2);
      }
    });

    test("axis ticks are in date order and sit at their dates", async ({ page }) => {
      const g = await geometry(page);
      const span = days(g.from, g.to);
      const ticks = await page.$$eval('[aria-label="Net worth"] .hchart text[data-date]', (els) =>
        els.map((e) => ({
          date: e.getAttribute("data-date") ?? "",
          x: Number(e.getAttribute("x")),
        })),
      );
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.map((t) => t.date)).toEqual([...ticks.map((t) => t.date)].sort());
      for (const t of ticks) {
        expect(Math.abs(t.x - (days(g.from, t.date) / span) * g.plotWidth)).toBeLessThanOrEqual(2);
      }
    });

    test("every range changes the domain and ALL starts at the first point", async ({ page }) => {
      const froms: string[] = [];
      for (const name of ["1M", "3M", "6M", "YTD", "1Y", "ALL"]) {
        await page
          .locator('[aria-label="Net worth"]')
          .getByRole("button", { name, exact: true })
          .click();
        froms.push((await geometry(page)).from);
      }
      expect(new Set(froms).size).toBe(froms.length);
      expect([...froms].sort().at(0)).toBe(froms.at(-1));

      const v = await verticesOf(page);
      expect(v[0]?.[0]).toBe(0);
      const ys = v.map((p) => p[1] ?? 0);
      expect(Math.min(...ys)).toBeGreaterThan(0);
      expect(Math.max(...ys)).toBeLessThan(244);
      expect(ys[0]).toBeLessThan(244);
    });
  });
}

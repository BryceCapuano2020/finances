import { expect, test } from "@playwright/test";
import { openDemo, ROUTES } from "./helpers.ts";

const MAX_BORDERS = 3;
const TARGET = 44;

for (const width of [1440, 390]) {
  test.describe(`foundation at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const route of ROUTES) {
      test(`${route} stays within the line budget`, async ({ page }) => {
        await openDemo(page, route);
        await page.waitForTimeout(200);
        const bordered = await page.evaluate(() =>
          [...document.querySelectorAll("body *")]
            .filter((e) => !e.closest("table"))
            .filter((e) => {
              const cs = getComputedStyle(e);
              const line = (w: string, s: string, c: string) =>
                Number.parseFloat(w) >= 1 && s !== "none" && c !== "rgba(0, 0, 0, 0)";
              return (
                line(cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor) ||
                line(cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor)
              );
            })
            .map((e) => `${e.tagName}.${e.className}`),
        );
        expect(bordered.length, bordered.join(", ")).toBeLessThanOrEqual(MAX_BORDERS);
      });

      test(`${route} keeps every chart line inside its plot`, async ({ page }) => {
        await openDemo(page, route);
        await page.waitForTimeout(200);
        const outside = await page.evaluate(() =>
          [...document.querySelectorAll("svg[data-plot-w]")].flatMap((svg) => {
            const w = Number(svg.getAttribute("data-plot-w"));
            const h = Number(svg.getAttribute("data-plot-h"));
            return [...svg.querySelectorAll("path.hchart-line, path.hchart-reference")]
              .filter((p) => {
                const b = (p as SVGGraphicsElement).getBBox();
                return (
                  b.x < -0.5 || b.y < -0.5 || b.x + b.width > w + 0.5 || b.y + b.height > h + 0.5
                );
              })
              .map((p) => p.getAttribute("class"));
          }),
        );
        expect(outside).toEqual([]);
      });

      test(`${route} draws chart ticks at 11px`, async ({ page }) => {
        await openDemo(page, route);
        await page.waitForTimeout(200);
        const off = await page.evaluate(() =>
          [...document.querySelectorAll(".hchart-text")]
            .filter((t) => {
              const scale = (t as SVGGraphicsElement).getScreenCTM()?.a ?? 1;
              return getComputedStyle(t).fontSize !== "11px" || Math.abs(scale - 1) > 0.02;
            })
            .map((t) => t.textContent),
        );
        expect(off).toEqual([]);
      });

      test(`${route} draws every chart label inside its svg`, async ({ page }) => {
        await openDemo(page, route);
        await page.waitForTimeout(200);
        const outside = await page.evaluate(() =>
          [...document.querySelectorAll("svg")].flatMap((svg) => {
            const box = svg.getBoundingClientRect();
            return [...svg.querySelectorAll("text")]
              .filter((t) => {
                const r = t.getBoundingClientRect();
                return (
                  r.left < box.left - 0.5 ||
                  r.right > box.right + 0.5 ||
                  r.top < box.top - 0.5 ||
                  r.bottom > box.bottom + 0.5
                );
              })
              .map((t) => t.textContent);
          }),
        );
        expect(outside).toEqual([]);
      });
    }
  });
}

test.describe("phone targets", () => {
  test.use({ viewport: { width: 390, height: 900 } });
  for (const route of ROUTES) {
    test(`${route} has 44px interactive elements`, async ({ page }) => {
      await openDemo(page, route);
      await page.waitForTimeout(200);
      const small = await page.evaluate((min) => {
        const visible = (e: Element) => {
          const r = e.getBoundingClientRect();
          const cs = getComputedStyle(e);
          return r.width > 2 && r.height > 2 && cs.visibility !== "hidden" && cs.opacity !== "0";
        };
        return [
          ...document.querySelectorAll(
            "a, button, select, textarea, summary, input:not([type=checkbox])",
          ),
        ]
          .filter(visible)
          .filter((e) => {
            const r = e.getBoundingClientRect();
            const after = getComputedStyle(e, "::after");
            const overlay = after.content !== "none" && after.position === "absolute";
            const w = Math.max(r.width, overlay ? Number.parseFloat(after.width) : 0);
            const h = Math.max(r.height, overlay ? Number.parseFloat(after.height) : 0);
            return h < min - 0.5 || w < min - 0.5;
          })
          .map(
            (e) =>
              `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`,
          );
      }, TARGET);
      expect(small).toEqual([]);
    });
  }
});

test("typography has no mono or uppercase text on screen", async ({ page }) => {
  await openDemo(page, "/spending");
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((e) => {
        const cs = getComputedStyle(e);
        return /mono/i.test(cs.fontFamily) || cs.textTransform === "uppercase";
      })
      .map((e) => `${e.tagName}.${e.className}`),
  );
  expect(bad).toEqual([]);
});

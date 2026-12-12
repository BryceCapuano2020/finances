import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const section = (page: Page) => page.locator('section[aria-label="Investment performance"]');

test.describe("investments", () => {
  test("the net worth view ends with tiles, a two-line chart and a legend", async ({ page }) => {
    await openDemo(page, "/?view=networth");
    const s = section(page);
    await s.scrollIntoViewIfNeeded();
    for (const label of ["Portfolio value", "Return", "SPY return", "Net contributions"]) {
      await expect(s).toContainText(label, { ignoreCase: true });
    }
    await expect(s.locator(".hchart-line")).toHaveCount(1);
    await expect(s.locator(".hchart-reference")).toHaveCount(1);
    await expect(s.locator(".legend")).toContainText("SPY with the same contributions");
    const last = await page
      .locator(".dash > *")
      .last()
      .evaluate((el) =>
        el.querySelector('section[aria-label="Investment performance"]')
          ? "Investment performance"
          : el.getAttribute("aria-label"),
      );
    expect(last).toBe("Investment performance");
  });

  test("the two lines share one x scale and the hover dot sits on the portfolio line", async ({
    page,
  }) => {
    await openDemo(page, "/accounts");
    const s = section(page);
    await s.scrollIntoViewIfNeeded();
    const xs = await s.evaluate((el) => {
      const first = (sel: string) => {
        const d = el.querySelector(sel)?.getAttribute("d") ?? "";
        const m = [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)];
        return [Number(m[0]?.[1]), Number(m[m.length - 1]?.[1])];
      };
      return { line: first(".hchart-line"), ref: first(".hchart-reference") };
    });
    expect(Math.abs((xs.line[0] ?? 0) - (xs.ref[0] ?? 1))).toBeLessThan(1);
    expect(Math.abs((xs.line[1] ?? 0) - (xs.ref[1] ?? 1))).toBeLessThan(1);
    const box = (await s.locator("svg").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.move(box.x + box.width * 0.5, box.y + 80);
    await expect(s.locator(".hchart-tip")).toContainText("SPY");
    const gap = await s.evaluate((el) => {
      const dot = el.querySelector<SVGCircleElement>(".hchart-dot");
      const line = el.querySelector<SVGPathElement>(".hchart-line");
      if (!dot || !line) throw new Error("missing");
      const ctm = line.getScreenCTM();
      const c = dot.getBoundingClientRect();
      const len = line.getTotalLength();
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 3000; i++) {
        const p = line.getPointAtLength((i / 3000) * len);
        best = Math.min(
          best,
          Math.hypot(
            p.x * (ctm?.a ?? 1) + (ctm?.e ?? 0) - (c.left + c.width / 2),
            p.y * (ctm?.d ?? 1) + (ctm?.f ?? 0) - (c.top + c.height / 2),
          ),
        );
      }
      return best;
    });
    expect(gap).toBeLessThanOrEqual(2);
  });

  test("Accounts offers 1Y, 3Y and ALL and each changes the domain", async ({ page }) => {
    await openDemo(page, "/accounts");
    const s = section(page);
    const froms: string[] = [];
    for (const name of ["1Y", "3Y", "ALL"]) {
      await s.getByRole("button", { name, exact: true }).click();
      await expect
        .poll(async () => (await s.locator("svg").getAttribute("data-from")) ?? "")
        .not.toBe(froms.at(-1) ?? "");
      froms.push((await s.locator("svg").getAttribute("data-from")) ?? "");
    }
    expect(new Set(froms).size).toBe(3);
  });

  test("says quietly when the benchmark has no prices yet", async ({ page }) => {
    await page.goto("/?demo&investments=no-prices#/accounts");
    const s = section(page);
    await expect(s).toContainText("Benchmark appears after the first price sync");
    await expect(s.locator(".hchart-reference")).toHaveCount(0);
    await expect(s).toContainText("SPY return", { ignoreCase: true });
  });
});

test("a single balance date shows dashes and no chart", async ({ page }) => {
  await page.goto("/?demo&investments=single-point#/accounts");
  const s = page.locator('section[aria-label="Investment performance"]');
  await expect(s).toContainText("Portfolio value", { ignoreCase: true });
  const returns = s
    .locator(".tile")
    .filter({ hasText: /return/i })
    .locator(".value");
  await expect(returns).toHaveText(["-", "-"]);
  await expect(s.locator(".hchart-line")).toHaveCount(0);
  await expect(s).toContainText("Contributions appear after the first investment transaction sync");
});

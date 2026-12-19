import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.setTimeout(180_000);
test.use({ timezoneId: "UTC" });

const PAGE = 500;
const CLICKS = 6;
const THROTTLE = 4;

const rowsFrom = (start: number, count: number) => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  return Array.from({ length: count }, (_, k) => {
    const i = start + k;
    const date = new Date(Date.UTC(2030, 10, 30) - i * 3_600_000 * 6).toISOString().slice(0, 10);
    return { ...template, id: `row-${String(i).padStart(5, "0")}`, date, merchant: `Shop ${i}` };
  });
};

/** Counts live ResizeObservers and the elements they watch, so cost per row is visible. */
const countObservers = (page: Page) =>
  page.addInitScript(() => {
    const Native = window.ResizeObserver;
    const stats = { made: 0, watched: 0 };
    (window as unknown as { __ro: typeof stats }).__ro = stats;
    window.ResizeObserver = class extends Native {
      constructor(cb: ResizeObserverCallback) {
        super(cb);
        stats.made += 1;
      }
      observe(el: Element, o?: ResizeObserverOptions) {
        stats.watched += 1;
        super.observe(el, o);
      }
      unobserve(el: Element) {
        stats.watched -= 1;
        super.unobserve(el);
      }
      disconnect() {
        super.disconnect();
      }
    };
  });

/** Waits until the list stops growing, so a click is timed on its own. */
const settle = async (page: Page) => {
  let last = -1;
  let steady = 0;
  while (steady < 3) {
    await page.waitForTimeout(400);
    const count = await page.evaluate(() => document.getElementsByClassName("tx-block").length);
    steady = count === last ? steady + 1 : 0;
    last = count;
  }
};

const work = async (cdp: CDPSession) => {
  const { metrics } = (await cdp.send("Performance.getMetrics")) as {
    metrics: Array<{ name: string; value: number }>;
  };
  const get = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  return {
    TaskDuration: get("TaskDuration"),
    LayoutDuration: get("LayoutDuration"),
    RecalcStyleDuration: get("RecalcStyleDuration"),
  };
};

const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ro: { made: number } }).__ro);

test("Load older keeps one ResizeObserver and a bounded mounted list", async ({ page }) => {
  await countObservers(page);
  let served = PAGE;
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => {
      const before = new URL(r.request().url()).searchParams.get("before");
      if (!before) return r.fulfill({ json: rowsFrom(0, PAGE) });
      const start = served;
      served += PAGE;
      return r.fulfill({ json: rowsFrom(start, PAGE) });
    },
  });
  await page.locator(".tx-block").first().waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  const times: number[] = [];
  const made: number[] = [];
  const recalc: number[] = [];
  const tasks: number[] = [];
  const layout: number[] = [];
  for (let click = 0; click < CLICKS; click++) {
    await expect
      .poll(
        async () => {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          return page.evaluate(() =>
            [...document.querySelectorAll("button")].some((x) =>
              x.textContent?.includes("Load older transactions"),
            ),
          );
        },
        { timeout: 90_000, intervals: [250] },
      )
      .toBe(true);
    await settle(page);
    const before = await work(cdp);
    const ms = await page.evaluate(async () => {
      const b = [...document.querySelectorAll("button")].find((x) =>
        x.textContent?.includes("Load older transactions"),
      );
      const t0 = performance.now();
      b?.click();
      const gone = () =>
        ![...document.querySelectorAll("button")].some((x) => x.textContent?.includes("Loading"));
      await new Promise((r) => setTimeout(r, 0));
      while (!gone()) await new Promise((r) => setTimeout(r, 10));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    times.push(Math.round(ms));
    await settle(page);
    const after = await work(cdp);
    tasks.push(Math.round((after.TaskDuration - before.TaskDuration) * 1000));
    layout.push(
      Math.round(
        (after.LayoutDuration -
          before.LayoutDuration +
          after.RecalcStyleDuration -
          before.RecalcStyleDuration) *
          1000,
      ),
    );
    // Style and layout of the whole mounted list, forced the same way after every click.
    recalc.push(
      await page.evaluate(() => {
        const t0 = performance.now();
        for (let i = 0; i < 5; i++) {
          document.body.style.letterSpacing = i % 2 ? "0px" : "0.01px";
          document.body.getBoundingClientRect();
        }
        document.body.style.letterSpacing = "";
        return Math.round((performance.now() - t0) / 5);
      }),
    );
    made.push((await stats(page)).made);
  }
  const rows = await page.locator(".tx-block").count();
  console.log(
    `rows=${rows} ms per click=${times.join(",")} main-thread ms=${tasks.join(",")} layout+style ms=${layout.join(",")} recalc ms=${recalc.join(",")} observers made=${made.join(",")}`,
  );
  // One shared observer for all rows: the count must not grow with the rows mounted.
  // Rows far above the viewport are unmounted, so the mounted count does not track pages loaded.
  expect(rows).toBeLessThan(PAGE);
  expect(made.at(-1)).toBeLessThanOrEqual(4);
});

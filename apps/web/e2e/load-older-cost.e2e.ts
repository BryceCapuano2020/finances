import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.setTimeout(180_000);
test.use({ timezoneId: "UTC" });

const PAGE = 500;
const CLICKS = 6;
const THROTTLE = 4;
/** The rows near the screen, 200 each way at 52px, and a few kept for the cursor. */
const MOUNTED_MAX = 450;
const MIN_ROW_PX = 30;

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

/** Waits until the list stops moving at the bottom, so a click is timed on its own. */
const settle = async (page: Page) => {
  let last = -1;
  let steady = 0;
  while (steady < 3) {
    await page.waitForTimeout(400);
    const count = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      return document.body.scrollHeight;
    });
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
    ScriptDuration: get("ScriptDuration"),
  };
};

const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ro: { made: number } }).__ro);

test("Load older keeps one ResizeObserver, a bounded page and a flat cost per click", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CPU throttling and metrics need the Chrome protocol");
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
  const scripts: number[] = [];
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
      // Find the button once. Searching every button on each poll would cost more with each
      // page loaded and be timed as if the app were slower.
      const b = [...document.querySelectorAll("button")].find((x) =>
        x.textContent?.includes("Load older transactions"),
      );
      const t0 = performance.now();
      b?.click();
      await new Promise((r) => setTimeout(r, 0));
      while (b?.isConnected && b.textContent?.includes("Loading"))
        await new Promise((r) => setTimeout(r, 10));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    times.push(Math.round(ms));
    await settle(page);
    const after = await work(cdp);
    tasks.push(Math.round((after.TaskDuration - before.TaskDuration) * 1000));
    scripts.push(Math.round((after.ScriptDuration - before.ScriptDuration) * 1000));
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
    `rows=${rows} ms per click=${times.join(",")} main-thread ms=${tasks.join(",")} script ms=${scripts.join(",")} layout+style ms=${layout.join(",")} recalc ms=${recalc.join(",")} observers made=${made.join(",")}`,
  );
  expect(made.at(-1)).toBeLessThanOrEqual(4);
  // Making a node costs more the more nodes the page holds, so rows far from the screen are
  // not mounted. Cost per click then stays level however many pages were loaded.
  expect(rows).toBeLessThanOrEqual(MOUNTED_MAX);
  // The list still takes the space of every loaded row, so the scrollbar is honest.
  expect(await page.evaluate(() => document.body.scrollHeight)).toBeGreaterThan(
    PAGE * CLICKS * MIN_ROW_PX,
  );
  const median = (xs: number[]) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? 0;
  // The last three clicks against the first three. On main the click time grew to 3 to 4 times.
  expect(median(times.slice(3))).toBeLessThanOrEqual(median(times.slice(0, 3)) * 2);
  expect(median(tasks.slice(3))).toBeLessThanOrEqual(median(tasks.slice(0, 3)) * 2);
});

test("Load older leaves the rows already on screen untouched", async ({ page }) => {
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
  for (let click = 0; click < 2; click++) {
    await expect
      .poll(
        async () => {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          return page.getByRole("button", { name: "Load older transactions" }).count();
        },
        { timeout: 60_000, intervals: [250] },
      )
      .toBe(1);
    await settle(page);
    // Watch only rows that are already there. New rows are added next to them, never inside.
    const firstNew = `row-${String(PAGE * (click + 1)).padStart(5, "0")}`;
    const touched = await page.evaluate(async (firstNew) => {
      const old = new Set(document.getElementsByClassName("tx-block"));
      let count = 0;
      const watch = new MutationObserver((records) => {
        for (const r of records) {
          const el = r.target instanceof Element ? r.target : r.target.parentElement;
          const block = el?.closest(".tx-block");
          if (block && old.has(block)) count += 1;
        }
      });
      watch.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      const b = [...document.querySelectorAll("button")].find((x) =>
        x.textContent?.includes("Load older transactions"),
      );
      b?.click();
      while (!document.querySelector(`[data-tx-id="${firstNew}"]`))
        await new Promise((r) => setTimeout(r, 20));
      await new Promise((r) => setTimeout(r, 500));
      watch.disconnect();
      return count;
    }, firstNew);
    expect(touched).toBe(0);
  }
});

test("rows far from the screen are not mounted, and j walks into them", async ({ page }) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => r.fulfill({ json: rowsFrom(0, 2000) }),
  });
  await page.locator(".tx-block").first().waitFor();
  await expect
    .poll(
      async () => {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        return page.locator('[data-tx-id="row-01999"]').count();
      },
      { intervals: [250], timeout: 30_000 },
    )
    .toBe(1);
  expect(await page.locator(".tx-block").count()).toBeLessThanOrEqual(MOUNTED_MAX);
  expect(await page.locator('[data-tx-id="row-00000"]').count()).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[data-tx-id="row-00000"]').waitFor();
  await page.locator(".tx-main").first().click();
  for (let i = 0; i < 40; i++) await page.keyboard.press("j");
  await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", "row-00040");
  await expect(page.locator(".tx-block.sel")).toBeInViewport();
});

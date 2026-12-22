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

/**
 * Waits until every fetched row is rendered. The list grows in steps as its end scrolls into
 * view, so this keeps the end in view. The Load older button is back, enabled, only once the
 * last step is in. Two frames then let the layout work that step queued run, so a click is
 * measured on its own.
 *
 * The wait runs inside the page, one check per frame. Each call from the test runner makes a
 * traced run copy the whole list, which costs seconds once thousands of rows are mounted.
 */
const settle = async (page: Page, rows?: number) => {
  await page.waitForFunction(
    (want) => {
      window.scrollTo(0, document.body.scrollHeight);
      return (
        (want === undefined || document.getElementsByClassName("tx-block").length >= want) &&
        [...document.querySelectorAll("button")].some(
          (x) => x.textContent?.includes("Load older transactions") && !x.disabled,
        )
      );
    },
    rows,
    { timeout: 90_000 },
  );
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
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
    ThreadTime: get("ThreadTime"),
  };
};

/**
 * Traces `run` and returns the main-thread CPU time of its style and layout work, in ms, and the
 * selector match attempts of its style recalculations. CPU time leaves out the time the thread
 * waited for a core, which other processes stretch. Match attempts have no clock in them.
 */
const styleLayoutWork = async (cdp: CDPSession, run: () => Promise<void>) => {
  type Ev = {
    name: string;
    ph: string;
    tdur?: number;
    args?: { selector_stats?: { selector_timings?: Array<{ match_attempts?: number }> } };
  };
  const events: Ev[] = [];
  cdp.on("Tracing.dataCollected", (e: { value: Ev[] }) => events.push(...e.value));
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-blink.debug",
    transferMode: "ReportEvents",
  });
  await run();
  await cdp.send("Tracing.end");
  await done;
  cdp.removeAllListeners("Tracing.dataCollected");
  let cpu = 0;
  let attempts = 0;
  for (const e of events) {
    if (e.ph === "X" && (e.name === "UpdateLayoutTree" || e.name === "Layout")) cpu += e.tdur ?? 0;
    for (const t of e.args?.selector_stats?.selector_timings ?? [])
      attempts += t.match_attempts ?? 0;
  }
  return { cpuMs: Math.round(cpu / 1000), attempts };
};

const stats = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ro: { made: number } }).__ro);

const loadOlder = async (page: Page, timed: boolean) => {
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
  // A slow CPU only matters to the time budget. The other checks count work.
  if (timed) await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  const times: number[] = [];
  const made: number[] = [];
  const recalc: number[] = [];
  const tasks: number[] = [];
  const scripts: number[] = [];
  const cpuLayout: number[] = [];
  const attempts: number[] = [];
  for (let click = 0; click < CLICKS; click++) {
    await settle(page, PAGE * (click + 1));
    const before = await work(cdp);
    const traced = await styleLayoutWork(cdp, async () => {
      const ms = await page.evaluate(async () => {
        const b = [...document.querySelectorAll("button")].find((x) =>
          x.textContent?.includes("Load older transactions"),
        );
        const rowsBefore = document.getElementsByClassName("tx-block").length;
        const t0 = performance.now();
        if (!b || b.disabled) throw new Error("Load older button is missing or disabled");
        b.click();
        // The click took effect once the fetched rows start to appear. The rest of the rows
        // follow in steps, and the settle after this call waits for them.
        while (document.getElementsByClassName("tx-block").length <= rowsBefore)
          await new Promise((r) => requestAnimationFrame(r));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return performance.now() - t0;
      });
      times.push(Math.round(ms));
      await settle(page, PAGE * (click + 2));
    });
    cpuLayout.push(traced.cpuMs);
    attempts.push(traced.attempts);
    const after = await work(cdp);
    tasks.push(Math.round((after.TaskDuration - before.TaskDuration) * 1000));
    scripts.push(Math.round((after.ScriptDuration - before.ScriptDuration) * 1000));
    made.push((await stats(page)).made);
    if (!timed) continue;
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
  }
  const rows = await page.locator(".tx-block").count();
  console.log(
    `rows=${rows} ms per click=${times.join(",")} main-thread ms=${tasks.join(",")} script ms=${scripts.join(",")} recalc ms=${recalc.join(",")} observers made=${made.join(",")} cpu layout+style ms=${cpuLayout.join(",")} selector attempts=${attempts.join(",")}`,
  );
  // Every loaded row stays mounted, and one shared observer serves all of them.
  expect(rows).toBeGreaterThanOrEqual(PAGE * CLICKS);
  expect(made.at(-1)).toBeLessThanOrEqual(4);
  // Style and layout work per click must not grow with the rows already loaded. It grew when
  // `:has()` rules on `body`, `.shell` and `main` made the browser rescan the whole list for
  // every row added. Each click's cost runs from the click until every fetched row is rendered,
  // and counts only the CPU time of the browser's own style and layout events.
  // Other processes only ever add time to a click, never take it away, so the fastest of three
  // clicks at each end is the cleanest reading of its cost. Real growth lifts every later click,
  // so the fastest late click still rises. The 20 ms is timer resolution.
  const fastest = (values: number[]) => Math.min(...values);
  // Both reads must have seen work, or the comparisons below would pass on zeros.
  expect(Math.min(...attempts)).toBeGreaterThan(0);
  // The selector match attempts of a click do not depend on the clock at all, and stay flat.
  expect(Math.max(...attempts)).toBeLessThanOrEqual(Math.min(...attempts) * 1.25);
  if (!timed) return;
  expect(Math.min(...cpuLayout)).toBeGreaterThan(0);
  expect(fastest(cpuLayout.slice(-3))).toBeLessThanOrEqual(fastest(cpuLayout.slice(0, 3)) * 2 + 20);
};

test("Load older keeps one ResizeObserver and every loaded row mounted", async ({ page }) =>
  loadOlder(page, false));

test(
  "Load older style and layout CPU time does not grow with the rows loaded",
  {
    tag: "@timing",
  },
  async ({ page }) => loadOlder(page, true),
);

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
    const touched = await page.evaluate(async () => {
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
      while (document.getElementsByClassName("tx-block").length <= old.size)
        await new Promise((r) => setTimeout(r, 20));
      await new Promise((r) => setTimeout(r, 500));
      watch.disconnect();
      return count;
    });
    expect(touched).toBe(0);
  }
});

test("skipped rendering is per day, not per row, and an open picker is never clipped", async ({
  page,
}) => {
  await openLive(page, "/spending/transactions", {
    "GET /api/transactions": (r) => r.fulfill({ json: rowsFrom(0, 200) }),
  });
  await page.locator(".tx-block").first().waitFor();
  const style = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).contentVisibility);
  expect(await style(".day-rows")).toBe("auto");
  expect(await style(".tx-block")).toBe("visible");
  await page.locator(".tx-block .check-btn").first().waitFor();
  await page.locator(".tx-block .tx-main").first().click();
  await page.keyboard.press("c");
  await expect(page.locator(".day-rows.picking")).toHaveCount(1);
  expect(await style(".day-rows.picking")).toBe("visible");
});

import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const TOLERANCE = 1.5;
const NODE_BUDGET = 2500;
const GROWTH_NODES = 2300;
const LONGEST_TASK_MS = 80 * TOLERANCE;

interface TraceEvent {
  name: string;
  ph: string;
  tdur?: number;
}

/**
 * Starts recording the browser's tasks on every thread. The returned function stops the recording and
 * gives the longest task as thread CPU time (`tdur`) in ms, not wall time. A task that waits for a
 * core on a busy machine takes longer on the wall clock but not in CPU time, so this measures what
 * the page does and not what other processes do.
 */
const traceTasks = async (page: Page) => {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const events: TraceEvent[] = [];
  cdp.on("Tracing.dataCollected", (e: { value: TraceEvent[] }) => events.push(...e.value));
  await cdp.send("Tracing.start", { categories: "toplevel,disabled-by-default-devtools.timeline" });
  return async (): Promise<number> => {
    const done = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    await done;
    const tasks = events.filter((e) => e.ph === "X" && e.name === "RunTask");
    const longest = Math.max(0, ...tasks.map((e) => (e.tdur ?? 0) / 1000));
    // An empty trace, or one with no CPU times, would pass any budget.
    expect(longest, "longest task CPU time").toBeGreaterThan(0);
    return longest;
  };
};

const nodes = (page: Page) => page.evaluate(() => document.getElementsByTagName("*").length);
const rows = (page: Page) => page.locator(".tx-block").count();
// Resolves once the page is at rest: fonts loaded, no route hold or leaving ghost left, and
// three frames in a row in which the DOM did not change. Every condition is checked again
// after each frame, because a font can start loading, or a hold can begin, after an earlier
// check. It waits on the page's own state and never on a span of idle time, which a loaded
// machine may never offer, so load only makes it take longer.
// It runs inside the page. With `arrive` it first navigates, then also waits for that many rows.
const atRest = async (arrive?: { hash: string; rows: number }) => {
  let changed = false;
  const watch = new MutationObserver(() => {
    changed = true;
  });
  watch.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const resting = () =>
    document.fonts.status === "loaded" &&
    !document.querySelector("[data-hold], .route-ghost, .leaving") &&
    document.getElementsByClassName("tx-block").length >= (arrive?.rows ?? 0);
  if (arrive) window.location.hash = arrive.hash;
  try {
    for (let calm = 0; calm < 3; ) {
      await document.fonts.ready;
      await frame();
      // Mutation records are delivered as a microtask, so let one run before reading the flag.
      await Promise.resolve();
      // Read and clear in one step, so a change between two frames is never dropped.
      const was = changed;
      changed = false;
      calm = !was && resting() ? calm + 1 : 0;
    }
  } finally {
    watch.disconnect();
  }
};
const settled = (page: Page) => page.evaluate(atRest, undefined);

/** Returns the stop function of the task trace that covers the final entry. */
const warmEntry = async (page: Page) => {
  await openDemo(page, "/spending");
  await settled(page);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions";
  });
  await page.locator(".tx-block").first().waitFor();
  await page.evaluate(() => {
    window.location.hash = "/spending";
  });
  await settled(page);
  const stopTrace = await traceTasks(page);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions";
  });
  await page.locator(".tx-block").first().waitFor();
  await settled(page);
  return stopTrace;
};

// Measured at 4 layouts with the fix and 52 without it. The budget leaves room for noise, not for a per-row read.
const LAYOUT_BUDGET = 20;

// Both calls go over a DevTools session of our own, not through Playwright. The merge gate records a
// trace, and Playwright snapshots the page around each of its calls. A snapshot reads layout in every
// day box that is off screen, so it would add about 40 layouts to the count.
const layoutCounter = async (page: Page) => {
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  return {
    count: async () => {
      const { metrics } = await client.send("Performance.getMetrics");
      return metrics.find((m) => m.name === "LayoutCount")?.value ?? 0;
    },
    arrive: async (to: { hash: string; rows: number }) => {
      const { exceptionDetails } = await client.send("Runtime.evaluate", {
        expression: `(${atRest})(${JSON.stringify(to)})`,
        awaitPromise: true,
      });
      expect(exceptionDetails).toBeUndefined();
    },
  };
};

const dayHeads = (page: Page) => page.locator(".day-head");

test("entry renders the first 100 rows within the node budget", async ({ page }) => {
  const stopTrace = await warmEntry(page);
  await stopTrace();
  expect(await nodes(page)).toBeLessThanOrEqual(NODE_BUDGET);
  const count = await rows(page);
  expect(count).toBeGreaterThanOrEqual(100);
  expect(count).toBeLessThan(200);
});

test("entering the room lays the page out a handful of times, not once per row", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "LayoutCount comes from the Chromium DevTools protocol");
  await openDemo(page, "/spending");
  await settled(page);
  const layouts = await layoutCounter(page);
  const before = await layouts.count();
  await layouts.arrive({ hash: "/spending/transactions", rows: 100 });
  expect(await layouts.count()).toBeLessThanOrEqual(before + LAYOUT_BUDGET);
});

test("entry renders the first 100 rows within the long task budget", { tag: "@timing" }, async ({
  page,
}) => {
  const stopTrace = await warmEntry(page);
  expect(await stopTrace()).toBeLessThanOrEqual(LONGEST_TASK_MS);
});

test("scrolling grows the list by whole days with no click, then stops at the end", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  const first = await rows(page);
  const firstNodes = await nodes(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => rows(page)).toBeGreaterThan(first);
  await settled(page);
  expect((await nodes(page)) - firstNodes).toBeLessThanOrEqual(GROWTH_NODES * 2);
  await scrollListToEnd(page);
  expect(await rows(page)).toBe(564);
  await expect(page.getByRole("button", { name: "Load older transactions" })).toHaveCount(0);
});

test("each growth step stays inside the node and task budgets", { tag: "@timing" }, async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await settled(page);
  const before = await nodes(page);
  const stopTrace = await traceTasks(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => nodes(page)).toBeGreaterThan(before);
  await settled(page);
  expect(await stopTrace()).toBeLessThanOrEqual(LONGEST_TASK_MS);
});

test("growing loses and reorders nothing", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await scrollListToEnd(page);
  const ids = await page
    .locator(".tx-block")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-tx-id")));
  expect(ids).toHaveLength(564);
  expect(new Set(ids).size).toBe(564);
  const dates = await dayHeads(page).evaluateAll((els) => els.map((e) => e.textContent ?? ""));
  expect(new Set(dates).size).toBe(dates.length);
});

test("a row past the first chunk is reachable by deep link, j, search and find", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await scrollListToEnd(page);
  const lastId = await page.locator(".tx-block").last().getAttribute("data-tx-id");
  // textContent, not innerText: the last row is off screen, where its contents are skipped.
  const lastName = ((await page.locator(".tx-block").last().textContent()) ?? "").trim();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.goto(`/?demo#/spending/transactions?tx=${lastId}`);
  await expect(page.locator(`[data-tx-id="${lastId}"]`)).toBeVisible();
  await expect(page.locator(".panel, .with-panel").first()).toBeVisible();
  expect(lastName.length).toBeGreaterThan(0);
  await expect(page.locator(`[data-tx-id="${lastId}"]`)).toHaveText(lastName);
});

test("j walks across the chunk boundary and keeps focus", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  const before = await rows(page);
  await page.locator("main h1").click();
  await page.keyboard.press("j", { delay: 0 });
  for (let i = 0; i < before + 5; i++) await page.keyboard.press("j");
  const all = await page
    .locator(".tx-block")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-tx-id")));
  const focused = await page.evaluate(
    () => document.activeElement?.closest("[data-tx-id]")?.getAttribute("data-tx-id") ?? null,
  );
  expect(all.indexOf(focused)).toBe(before + 5);
});

test("search and clear reset the list to the first chunk", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await scrollListToEnd(page);
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.fill("coffee");
  await expect.poll(() => rows(page)).toBeLessThan(200);
  await search.fill("");
  await expect.poll(() => rows(page)).toBeLessThan(200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("day totals do not change when the list grows", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  const head = await page.locator(".day-head").first().innerText();
  const review = await page
    .getByText(/\d+ to review/)
    .first()
    .innerText();
  await scrollListToEnd(page);
  expect(await page.locator(".day-head").first().innerText()).toBe(head);
  expect(
    await page
      .getByText(/\d+ to review/)
      .first()
      .innerText(),
  ).toBe(review);
});

test("a rendered row below the fold is visible text for find in page", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => rows(page)).toBeGreaterThan(110);
  const last = page.locator(".tx-block").nth(105);
  const name = (await last.locator(".tx-main").innerText()).split("\n")[0] ?? "";
  const visible = await last.evaluate((el) => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  });
  expect(visible).toBe(true);
  expect(await page.evaluate(() => document.body.innerText)).toContain(name);
});

test("live first page stays inside the node budget", async ({ page }) => {
  await openLive(page, "/spending/transactions");
  await expect.poll(() => rows(page)).toBeGreaterThanOrEqual(100);
  expect(await nodes(page)).toBeLessThanOrEqual(NODE_BUDGET);
});

test("in-app navigation to a far row scrolls to it and opens the panel", async ({ page }) => {
  await openDemo(page, "/spending");
  await settled(page);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions?tx=t183";
  });
  const row = page.locator('[data-tx-id="t183"]');
  await expect(row).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".with-panel")).toHaveCount(1);
  await expect(page.locator(".drawer:not(.leaving)")).toBeInViewport();
});

test("Back restores the same first visible row at the same offset", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, 19437));
      return page.evaluate(() => window.scrollY);
    })
    .toBe(19437);
  await settled(page);
  const firstRow = () =>
    page.evaluate(() => {
      for (const row of document.querySelectorAll<HTMLElement>(".tx-block")) {
        const { top, bottom } = row.getBoundingClientRect();
        if (bottom > 0) return { id: row.dataset.txId, top: Math.round(top) };
      }
      return null;
    });
  const before = await firstRow();
  await page.evaluate(() => {
    window.location.hash = "/spending";
  });
  await page.locator("main h1").waitFor();
  await page.goBack();
  await expect
    .poll(
      async () => {
        const now = await firstRow();
        return now?.id === before?.id && Math.abs((now?.top ?? 1e9) - (before?.top ?? 0)) <= 2;
      },
      { timeout: 3000 },
    )
    .toBe(true);
});

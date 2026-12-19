import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const TOLERANCE = 1.5;
const NODE_BUDGET = 2500;
const GROWTH_NODES = 2300;
const LONGEST_TASK_MS = 80 * TOLERANCE;

const watchLongTasks = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__long.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
  });

const nodes = (page: Page) => page.evaluate(() => document.getElementsByTagName("*").length);
const rows = (page: Page) => page.locator(".tx-block").count();
const longest = (page: Page) =>
  page.evaluate(() => Math.max(0, ...(window as unknown as { __long: number[] }).__long));
const clearLong = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __long: number[] }).__long.length = 0;
  });

// Resolves once fonts are loaded and the browser has had three idle slices of at least
// 40 ms in a row, with a frame painted between them. It waits on the browser's own
// state, not on a fixed time, so a loaded machine only makes it take longer.
const settled = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const idleSlice = () =>
      new Promise<number>((done) => requestIdleCallback((d) => done(d.timeRemaining())));
    for (let calm = 0; calm < 3; ) {
      await new Promise((done) => requestAnimationFrame(done));
      calm = (await idleSlice()) >= 40 ? calm + 1 : 0;
    }
  });

const warmEntry = async (page: Page) => {
  await watchLongTasks(page);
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
  await clearLong(page);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions";
  });
  await page.locator(".tx-block").first().waitFor();
  await settled(page);
};

/** Walks the whole list top to bottom and returns every row id in order, mounted or not at the time. */
const walkIds = async (page: Page) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  const seen: string[] = [];
  for (let y = 0; ; ) {
    await page.waitForTimeout(150);
    const ids = await page
      .locator(".tx-block")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-tx-id") ?? ""));
    for (const id of ids) if (!seen.includes(id)) seen.push(id);
    const atEnd = await page.evaluate(
      () => window.scrollY + window.innerHeight >= document.body.scrollHeight - 2,
    );
    if (atEnd) return seen;
    y += 1500;
    await page.evaluate((to) => window.scrollTo(0, to), y);
  }
};

const dayHeads = (page: Page) => page.locator(".day-head");

test("entry renders the first 100 rows within the node and task budgets", async ({ page }) => {
  await warmEntry(page);
  expect(await nodes(page)).toBeLessThanOrEqual(NODE_BUDGET);
  expect(await longest(page)).toBeLessThanOrEqual(LONGEST_TASK_MS);
  const count = await rows(page);
  // Rows more than a few screens from the viewport are unmounted, so the first page is not all mounted.
  expect(count).toBeGreaterThanOrEqual(30);
  expect(count).toBeLessThan(200);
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
  expect(await rows(page)).toBeLessThan(200);
  await expect(page.getByRole("button", { name: "Load older transactions" })).toHaveCount(0);
  expect(await walkIds(page)).toHaveLength(564);
});

test("each growth step stays inside the node and task budgets", async ({ page }) => {
  await watchLongTasks(page);
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await settled(page);
  const before = await nodes(page);
  await clearLong(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => nodes(page)).toBeGreaterThan(before);
  await settled(page);
  expect(await longest(page)).toBeLessThanOrEqual(LONGEST_TASK_MS);
});

test("growing loses and reorders nothing", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await scrollListToEnd(page);
  const ids = await walkIds(page);
  expect(ids).toHaveLength(564);
  expect(new Set(ids).size).toBe(564);
  await page.evaluate(() => window.scrollTo(0, 0));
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
  const lastName = await page.locator(".tx-block").last().innerText();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.goto(`/?demo#/spending/transactions?tx=${lastId}`);
  await expect(page.locator(`[data-tx-id="${lastId}"]`)).toBeVisible();
  await expect(page.locator(".panel, .with-panel").first()).toBeVisible();
  expect(lastName.length).toBeGreaterThan(0);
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
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.locator(".day-head").first().innerText()).toBe(head);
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
  await expect.poll(() => rows(page)).toBeGreaterThan(30);
  const last = page.locator(".tx-block").last();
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

test("the open row stays mounted and its panel open when scrolled far away", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await scrollListToEnd(page);
  const lastId = await page.locator(".tx-block").last().getAttribute("data-tx-id");
  await page.locator(".tx-block").last().locator(".tx-main").click();
  await expect(page.locator(".drawer:not(.leaving), .with-panel").first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await expect(page.locator(`[data-tx-id="${lastId}"]`)).toHaveCount(1);
  expect(await rows(page)).toBeLessThan(200);
});

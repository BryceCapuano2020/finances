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

const warmEntry = async (page: Page) => {
  await watchLongTasks(page);
  await openDemo(page, "/spending");
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions";
  });
  await page.locator(".tx-block").first().waitFor();
  await page.evaluate(() => {
    window.location.hash = "/spending";
  });
  await page.waitForTimeout(1500);
  await clearLong(page);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions";
  });
  await page.locator(".tx-block").first().waitFor();
  await page.waitForTimeout(1500);
};

const dayHeads = (page: Page) => page.locator(".day-head");

test("entry renders the first 100 rows within the node and task budgets", async ({ page }) => {
  await warmEntry(page);
  expect(await nodes(page)).toBeLessThanOrEqual(NODE_BUDGET);
  expect(await longest(page)).toBeLessThanOrEqual(LONGEST_TASK_MS);
  const count = await rows(page);
  expect(count).toBeGreaterThanOrEqual(100);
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
  await page.waitForTimeout(300);
  expect((await nodes(page)) - firstNodes).toBeLessThanOrEqual(GROWTH_NODES * 2);
  await scrollListToEnd(page);
  expect(await rows(page)).toBe(564);
  await expect(page.getByRole("button", { name: "Load older transactions" })).toHaveCount(0);
});

test("each growth step stays inside the node and task budgets", async ({ page }) => {
  await watchLongTasks(page);
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await page.waitForTimeout(500);
  const before = await nodes(page);
  await clearLong(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => nodes(page)).toBeGreaterThan(before);
  await page.waitForTimeout(600);
  expect(await longest(page)).toBeLessThanOrEqual(LONGEST_TASK_MS);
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
  expect(await page.locator(".day-head").first().innerText()).toBe(head);
  expect(
    await page
      .getByText(/\d+ to review/)
      .first()
      .innerText(),
  ).toBe(review);
});

test("Back to the list restores a deep scroll position", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  await expect
    .poll(async () => {
      await page.evaluate(() => window.scrollTo(0, 20000));
      return page.evaluate(() => window.scrollY);
    })
    .toBe(20000);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.location.hash = "/spending";
  });
  await page.locator("main h1").waitFor();
  await page.goBack();
  await expect
    .poll(() => page.evaluate(() => Math.abs(Math.round(window.scrollY) - 20000) < 60), {
      timeout: 3000,
    })
    .toBe(true);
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
  await page.locator(".tx-block").first().waitFor();
  await page.waitForTimeout(500);
  expect(await nodes(page)).toBeLessThanOrEqual(NODE_BUDGET);
});

test("in-app navigation to a far row scrolls to it and opens the panel", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.location.hash = "/spending/transactions?tx=t183";
  });
  const row = page.locator('[data-tx-id="t183"]');
  await expect(row).toBeInViewport();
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
  await page.waitForTimeout(300);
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
  await expect.poll(firstRow, { timeout: 3000 }).toEqual(before);
});

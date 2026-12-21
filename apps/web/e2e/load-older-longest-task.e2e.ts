import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.setTimeout(120_000);
test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const PAGE = 500;
// Odd, so the median is one click. One click can be stretched by another process taking the CPU
// for the length of a step, which no code change prevents. A real slow step slows every click.
const CLICKS = 5;
// The same 80 ms budget with 1.5x tolerance as list-performance.e2e.ts.
const LONGEST_TASK_MS = 80 * 1.5;

const rowsFrom = (start: number, count: number) => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  return Array.from({ length: count }, (_, k) => {
    const i = start + k;
    const date = new Date(Date.UTC(2030, 10, 30) - i * 3_600_000 * 6).toISOString().slice(0, 10);
    return {
      ...template,
      id: `row-${String(i).padStart(5, "0")}`,
      date,
      merchant: `Shop ${i}`,
    };
  });
};

const watchLongTasks = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__long.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
  });

test("each live Load older click keeps its longest task under budget at 1x CPU", {
  tag: "@timing",
}, async ({ page }) => {
  await watchLongTasks(page);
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
  // Only Chromium reports long tasks. Without the entry type every click would read 0 ms.
  expect(await page.evaluate(() => PerformanceObserver.supportedEntryTypes)).toContain("longtask");
  const button = page.getByRole("button", {
    name: "Load older transactions",
  });
  const rows = page.locator(".tx-block");
  const longest: number[] = [];
  for (let click = 0; click < CLICKS; click++) {
    await scrollListToEnd(page);
    await expect(button).toBeEnabled();
    const before = await rows.count();
    // Everything still running from the earlier steps ends before the click is measured.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(undefined))),
        ),
    );
    await page.evaluate(() => {
      (window as unknown as { __long: number[] }).__long.length = 0;
    });
    await button.evaluate((el) => (el as HTMLButtonElement).click());
    // The fetched rows mount in later steps while the end stays in view. The click is done
    // once every fetched row is in and the button is back, so every step is measured. The
    // list grows as its end scrolls into view, so each poll keeps the end in view.
    await expect
      .poll(
        async () => {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          return rows.count();
        },
        { timeout: 60_000 },
      )
      .toBe(before + PAGE);
    await expect(button).toBeEnabled();
    // Two frames after the last rows appear, so their paint is inside the measure.
    // Long tasks are delivered after the task ends, so a frame also lets them arrive.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(undefined))),
        ),
    );
    longest.push(
      await page.evaluate(() => Math.max(0, ...(window as unknown as { __long: number[] }).__long)),
    );
  }
  console.log(`longest task per click ms=${longest.map(Math.round).join(",")}`);
  // The budget is unchanged. It is measured on the median of the clicks, not the worst click,
  // the same way action-budgets.e2e.ts takes a median.
  const median = [...longest].sort((a, b) => a - b)[Math.floor(CLICKS / 2)] ?? 0;
  expect(median, `longest task per click ms=${longest}`).toBeLessThanOrEqual(LONGEST_TASK_MS);
});

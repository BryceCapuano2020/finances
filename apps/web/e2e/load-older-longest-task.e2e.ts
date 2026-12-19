import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

test.setTimeout(120_000);
test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const PAGE = 500;
const CLICKS = 3;
const LONGEST_TASK_MS = 120;

const rowsFrom = (start: number, count: number) => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  return Array.from({ length: count }, (_, k) => {
    const i = start + k;
    const date = new Date(Date.UTC(2030, 10, 30) - i * 3_600_000 * 6).toISOString().slice(0, 10);
    return { ...template, id: `row-${String(i).padStart(5, "0")}`, date, merchant: `Shop ${i}` };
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

test("each live Load older click keeps its longest task under budget at 1x CPU", async ({
  page,
}) => {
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
  const button = page.getByRole("button", { name: "Load older transactions" });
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
    await expect.poll(() => rows.count()).toBeGreaterThan(before);
    // Two frames after the first new rows appear, so their paint is inside the measure.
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
  for (const ms of longest) expect(ms).toBeLessThanOrEqual(LONGEST_TASK_MS);
});

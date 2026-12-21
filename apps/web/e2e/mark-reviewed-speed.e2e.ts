import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const BUDGET_MS = 150;
const RUNS = 9;
const COPIES = 2;

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

test("Mark reviewed paints within 150 ms at 4x CPU throttle", { tag: "@timing" }, async ({
  page,
}) => {
  const snapshot = demoSnapshot();
  const base = snapshot.transactions;
  const transactions = Array.from({ length: COPIES }, (_, c) =>
    base.map((t) => ({ ...t, id: `${t.id}-${c}`, reviewed: c === 0 ? t.reviewed : true })),
  ).flat();
  const big = { ...snapshot, transactions };
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(big) }),
    "GET /api/transactions": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify(transactions.slice(0, 500)),
      }),
  });
  await page.locator(".tx-block.unreviewed .check-btn").first().waitFor();
  await page.evaluate(() => {
    const w = window as unknown as { __paint: number[]; __wait: Array<() => void> };
    w.__paint = [];
    w.__wait = [];
    let t0 = 0;
    // The app acts on click. Start at the click's own input time, so the gap the test runner
    // leaves between mouse down and mouse up (a round trip, slowed by the throttle) is not
    // charged to the app.
    document.addEventListener(
      "click",
      (e) => {
        t0 = e.timeStamp;
      },
      true,
    );
    new MutationObserver((records) => {
      if (!t0) return;
      const hit = records.some(
        (r) => r.attributeName === "aria-pressed" && (r.target as Element).ariaPressed === "true",
      );
      if (!hit) return;
      const start = t0;
      t0 = 0;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          w.__paint.push(performance.now() - start);
          for (const done of w.__wait.splice(0)) done();
        }),
      );
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-pressed"],
    });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const press = async (n: number) => {
    const unreviewed = page.locator(".tx-block.unreviewed");
    const left = (await unreviewed.count()) - 1;
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
    await unreviewed.locator(".check-btn").first().click();
    // One call that the page answers itself, so the runner sends nothing while the press paints.
    await page.evaluate(
      (count) =>
        new Promise<void>((done) => {
          const w = window as unknown as { __paint: number[]; __wait: Array<() => void> };
          const check = () => (w.__paint.length >= count ? done() : w.__wait.push(check));
          check();
        }),
      n,
    );
    // The next press starts once this one is done: the row is marked, its exit animation is over,
    // the save has been answered, and the page has gone idle. The app catches its counts up in a
    // transition after the row paints, and that work must not land inside the next press.
    await expect(unreviewed).toHaveCount(left);
    await expect(page.locator(".tx-block.leaving")).toHaveCount(0);
    await saved;
    await page.evaluate(() => new Promise<void>((done) => requestIdleCallback(() => done())));
  };
  await press(1);
  for (let i = 0; i < RUNS; i++) await press(i + 2);
  const paint = await page.evaluate(() => (window as unknown as { __paint: number[] }).__paint);
  const measured = paint.slice(1);
  console.log("mark reviewed ms", measured.map(Math.round), "median", Math.round(median(measured)));
  expect(median(measured)).toBeLessThan(BUDGET_MS);
});

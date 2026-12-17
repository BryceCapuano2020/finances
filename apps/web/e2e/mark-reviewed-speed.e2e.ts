import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const BUDGET_MS = 150;
const RUNS = 9;
const COPIES = 2;

// A timing test, so it retries when parallel workers make the machine busy.
test.describe.configure({ retries: 2 });
test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

test("Mark reviewed paints within 150 ms at 4x CPU throttle", async ({ page }) => {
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
    const w = window as unknown as { __paint: number[] };
    w.__paint = [];
    let t0 = 0;
    document.addEventListener(
      "pointerdown",
      () => {
        t0 = performance.now();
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
        requestAnimationFrame(() => w.__paint.push(performance.now() - start)),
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
    await page.locator(".tx-block.unreviewed .check-btn").first().click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __paint: number[] }).__paint.length))
      .toBe(n);
    await page.waitForTimeout(300);
  };
  await press(1);
  for (let i = 0; i < RUNS; i++) await press(i + 2);
  const paint = await page.evaluate(() => (window as unknown as { __paint: number[] }).__paint);
  const measured = paint.slice(1);
  console.log("mark reviewed ms", measured.map(Math.round), "median", Math.round(median(measured)));
  expect(median(measured)).toBeLessThan(BUDGET_MS);
});

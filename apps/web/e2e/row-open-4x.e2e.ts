import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.setTimeout(120_000);
test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const RUNS = 7;
const BUDGET_MS = 150;

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

test("opening a row stays under 150 ms at 4x CPU", { tag: "@timing" }, async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(".tx-block").first().waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const times: number[] = [];
  for (let i = 0; i < RUNS + 1; i++) {
    // One call in the page: click, then wait for the drawer and two frames. No runner round trips.
    const ms = await page.evaluate(async () => {
      const el = document.querySelector<HTMLElement>("[data-tx-open]");
      if (!el) throw new Error("no row to open");
      const t0 = performance.now();
      el.click();
      while (!document.querySelector(".drawer")) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    times.push(ms);
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.evaluate(() => new Promise<void>((d) => requestIdleCallback(() => d())));
  }
  const measured = times.slice(1);
  console.log("row open ms", measured.map(Math.round), "median", Math.round(median(measured)));
  expect(median(measured)).toBeLessThan(BUDGET_MS);
});

test("the first open after a load stays under 150 ms at 4x CPU", { tag: "@timing" }, async ({
  browser,
}) => {
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const page = await browser.newPage();
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-block").first().waitFor();
    // Idle alone comes while the other screens' code is still downloading, and then that code runs
    // in the middle of the measured open. Wait for all of it, then for idle.
    await page.locator("html[data-prefetched]").waitFor();
    await page.evaluate(() => new Promise<void>((d) => requestIdleCallback(() => d())));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    times.push(
      await page.evaluate(async () => {
        const el = document.querySelector<HTMLElement>("[data-tx-open]");
        if (!el) throw new Error("no row to open");
        const t0 = performance.now();
        el.click();
        while (!document.querySelector(".drawer"))
          await new Promise((r) => requestAnimationFrame(r));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return performance.now() - t0;
      }),
    );
    await page.close();
  }
  console.log("first row open ms", times.map(Math.round), "median", Math.round(median(times)));
  expect(median(times)).toBeLessThan(BUDGET_MS);
});

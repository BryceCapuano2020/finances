import type { ActionPoint } from "@finances/core";
import { expect, test } from "@playwright/test";
import { serve } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const PATCH_MS = 400;
const FRAME_BLOCK_MS = 250;

declare global {
  interface Window {
    __beacons: Promise<string>[];
  }
}

test("an action does not count the request of the next action, even before that one is reported", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__beacons = [];
    navigator.sendBeacon = (_url, data) => {
      window.__beacons.push((data as Blob).text());
      return true;
    };
  });
  await page.route("**/api/**", async (route) => {
    if (route.request().method() === "GET") return serve(route);
    await new Promise((done) => setTimeout(done, PATCH_MS));
    return route.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.goto("/#/spending/transactions");
  await page.locator(".tx-block").nth(3).waitFor();

  // Hold back the next action's frame so the first action's settle timer fires before event
  // timing reports it.
  await page.evaluate((ms) => {
    document.addEventListener(
      "click",
      (e) => {
        if (!(e.target as Element).closest('[data-action="transactions.mark-reviewed"]')) return;
        requestAnimationFrame(() => {
          const until = performance.now() + ms;
          while (performance.now() < until);
        });
      },
      true,
    );
  }, FRAME_BLOCK_MS);

  await page.locator("[data-tx-open]").first().click();
  // Wait for the first action's result, not for a fixed time, then press the next action.
  await expect(page.locator(".tx-block.sel")).toHaveCount(1);
  await page.locator(".tx-block .check-btn").nth(3).click();

  const flushed = async (): Promise<ActionPoint[]> => {
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const bodies = await page.evaluate(() => Promise.all(window.__beacons));
    return bodies.flatMap((b) => JSON.parse(b) as ActionPoint[]);
  };
  await expect
    .poll(async () => (await flushed()).map((p) => p.action))
    .toEqual(expect.arrayContaining(["transactions.open", "transactions.mark-reviewed"]));

  const points = await flushed();
  const first = points.find((p) => p.action === "transactions.open");
  const next = points.find((p) => p.action === "transactions.mark-reviewed");
  expect(points.filter((p) => p.action === "transactions.mark-reviewed")).toHaveLength(1);
  expect(first?.requests).toBe(0);
  expect(next?.requests).toBe(1);
});

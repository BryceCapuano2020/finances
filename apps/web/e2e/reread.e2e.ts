import { expect, type Page, type Route, test } from "@playwright/test";
import { demoNetWorthByAccount, demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const hold = () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { held, release };
};

const focus = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
  });

test("coming back to the tab does not throw away a read already under way", async ({ page }) => {
  const third = hold();
  let reads = 0;
  let banks = 0;
  await openLive(page, "/settings/connections", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2 || reads > 3) return respond(500)(r);
      if (reads === 3) await third.held;
      return r.fulfill({ json: demoSnapshot() });
    },
    "GET /api/plaid/items": (r: Route) => {
      banks += 1;
      return banks === 1 ? respond(500)(r) : r.fulfill({ json: { items: [] } });
    },
  });
  const failed = page.getByText("Can't load banks");
  const retry = failed.getByRole("button", { name: "Retry" });
  const lost = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  await retry.click();
  await lost;
  await retry.click();
  await expect.poll(() => reads).toBe(3);
  await focus(page);
  third.release();
  await expect(failed).toHaveCount(0);
  expect(reads).toBe(3);
});

test("a save that works does not wait for a read still owed from before", async ({ page }) => {
  const third = hold();
  let reads = 0;
  let writes = 0;
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) return respond(500)(r);
      if (reads === 3) await third.held;
      return r.fulfill({ json: demoSnapshot() });
    },
    "GET /api/net-worth": (r) => {
      const on = new URL(r.request().url()).searchParams.get("backfill") !== "0";
      return r.fulfill({ json: demoNetWorthByAccount(on) });
    },
    "PATCH /api/preferences": (r) => {
      writes += 1;
      return writes === 1 ? respond(500)(r) : respond(200, { preferences: [] })(r);
    },
  });
  const chart = page.locator('[aria-label="Net worth"]');
  await chart.getByRole("button", { name: "ALL", exact: true }).click();
  const line = () => chart.locator(".hchart-line").getAttribute("d");
  const before = await line();
  const toggle = page.getByRole("switch", { name: /Include accounts before they connected/ });
  const lost = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  await toggle.setChecked(false, { force: true });
  await lost;
  await expect(toggle).toBeChecked();
  await toggle.setChecked(false, { force: true });
  await expect.poll(() => reads).toBe(3);
  await expect.poll(line).not.toBe(before);
  third.release();
});

import { expect, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const serve = (showCents: boolean, paybackCents: number) => {
  const snapshot = demoSnapshot();
  snapshot.preferences = { ...snapshot.preferences, showCents } as typeof snapshot.preferences;
  snapshot.transactions = snapshot.transactions.map((t) =>
    t.id === "t-lee" ? { ...t, amountCents: paybackCents } : t,
  );
  const body = (r: Route, value: unknown) => r.fulfill({ json: value });
  return {
    "GET /api/snapshot": (r: Route) => body(r, snapshot),
    "GET /api/transactions": (r: Route) => body(r, snapshot.transactions),
  };
};

const chip = (page: import("@playwright/test").Page) =>
  page.locator(".tx-block", { hasText: "Gear Depot" }).first().locator(".chip");

for (const width of [1440, 390]) {
  test(`the transactions Paid back chip shows cents when Show cents is on at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openLive(page, "/spending/transactions", serve(true, 4_500));
    await expect(chip(page)).toHaveText("Paid back $45.00");
  });
}

test("the transactions Paid back chip drops cents when Show cents is off", async ({ page }) => {
  await openLive(page, "/spending/transactions", serve(false, 4_550));
  await expect(chip(page)).toHaveText("Paid back $46");
});

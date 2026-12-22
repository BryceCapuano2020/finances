import { expect, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const serve = () => {
  const snapshot = demoSnapshot();
  const base = snapshot.transactions.find((t) => t.id === "t-gear");
  if (!base) throw new Error("demo has no t-gear");
  snapshot.transactions.push({
    ...base,
    id: "t-old",
    date: "2026-01-05",
    amountCents: -12_000,
    merchant: "Old Gear Shop",
  });
  snapshot.paybackLinks = [{ id: "plx", chargeId: "t-old", paybackId: "t-lee", confirmed: true }];
  const body = (r: Route, value: unknown) => r.fulfill({ json: value });
  return {
    "GET /api/snapshot": (r: Route) => body(r, snapshot),
    "GET /api/transactions": (r: Route) => body(r, snapshot.transactions),
  };
};

test("the Payback select shows a linked charge older than the lookback window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openLive(page, "/spending/transactions", serve());
  await page.locator('[data-tx-id="t-lee"] .tx-main').click();
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  await expect(drawer).toContainText("Old Gear Shop");
  await expect(drawer).not.toContainText(/Payback\s*None/);
});

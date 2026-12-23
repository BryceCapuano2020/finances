import {
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  merchantSpentCents,
  monthOf,
  type Snapshot,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

const MERCHANT = "Corner Market";
const demo = demoSnapshot();
const charge = demo.transactions
  .filter((t) => t.merchant === MERCHANT && monthOf(t.date) === monthOf(DEMO_TODAY))
  .filter((t) => t.amountCents < 0)
  .sort((a, b) => b.date.localeCompare(a.date))[0];

const withCharge = (change: Partial<Snapshot["transactions"][number]>): Snapshot => ({
  ...demo,
  transactions: demo.transactions.map((t) => (t.id === charge?.id ? { ...t, ...change } : t)),
});

const open = (page: Page, snapshot: Snapshot) =>
  openLive(page, `/spending/transactions?merchant=${encodeURIComponent(MERCHANT)}&via=tx`, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(snapshot) }),
  });

test("an excluded charge is listed with its tag and not counted", async ({ page }) => {
  const snapshot = withCharge({ countAsSpending: false, date: DEMO_TODAY });
  await open(page, snapshot);
  const panel = page.locator(".obj");
  const spent = merchantSpentCents(snapshot, MERCHANT, DEMO_TODAY);
  expect(spent).toBeLessThan(merchantSpentCents(demo, MERCHANT, DEMO_TODAY));
  await expect(panel.locator(".obj-figure .value")).toHaveText(formatDollars(spent));
  const row = panel.locator(`[data-tx-link="${charge?.id}"]`);
  await expect(row.locator(".tag.excluded")).toHaveText("Excluded");
  await expect(row.locator(".num.muted").last()).toBeVisible();
});

test("a refund larger than the month shows money in", async ({ page }) => {
  const snapshot = withCharge({ amountCents: 900_000 });
  await open(page, snapshot);
  const spent = merchantSpentCents(snapshot, MERCHANT, DEMO_TODAY);
  expect(spent).toBeLessThan(0);
  await expect(page.locator(".obj .obj-figure .value")).toContainText("+$");
});

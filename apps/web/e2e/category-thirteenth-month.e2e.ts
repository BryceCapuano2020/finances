import {
  addMonths,
  categoryActivity,
  DEMO_TODAY,
  demoSnapshot,
  historyStart,
  longerStart,
  monthEnd,
  monthOf,
  type Snapshot,
  windowed,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { categoryHref } from "../src/lib/hashRoute.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const MONTH = monthOf(DEMO_TODAY);
const THIRTEENTH = addMonths(MONTH, -12);
const demo = demoSnapshot();
const groceries = demo.categories.find((c) => c.name === "Groceries")?.id ?? "";
const charge = demo.transactions.find(
  (t) => t.categoryId === groceries && t.amountCents < 0 && !t.splits && !t.pending,
);
if (!charge) throw new Error("demo has no plain groceries charge");
const full: Snapshot = {
  ...demo,
  transactions: [
    ...demo.transactions,
    ...Array.from({ length: 11 }, (_, i) => ({
      ...charge,
      id: `plaid:before-${i}`,
      merchant: "Example Grocer",
      rawDescription: "EXAMPLE GROCER",
      date: `${addMonths(THIRTEENTH, -1 - i)}-10`,
      amountCents: -90_000,
    })),
  ],
};
const loaded = windowed(full, historyStart(DEMO_TODAY));
const rows = categoryActivity(full, groceries, `${THIRTEENTH}-01`, monthEnd(THIRTEENTH)).length;

const open = (page: Page, path: string, app: Snapshot) =>
  openLive(page, path, {
    "GET /api/snapshot": (r) => {
      const from = new URL(r.request().url()).searchParams.get("from");
      return r.fulfill({ json: from === longerStart(DEMO_TODAY) ? full : app });
    },
  });

const shown = async (page: Page, count: number) => {
  const listed = page.locator("[data-category-transactions] [data-tx-id]");
  await expect(listed).toHaveCount(count);
  await expect(page.locator(".obj")).toContainText("No changes yet");
  const top = page.getByRole("region", { name: "Top merchants 12 months" });
  await expect(top.locator("[data-merchant-link]").first()).toBeVisible();
  const [figures] = (await page.locator(".obj").innerText()).split("Transactions\n");
  return {
    figures: figures?.replace(/^Spending\n/, ""),
    rows: await listed.allTextContents(),
  };
};

const pageOf = (month: string) => `${categoryHref(groceries).slice(1)}?month=${month}`;
const bars = (page: Page) => page.locator(".obj-chart-wrap button[aria-label]");

test("a category opened from the thirteenth month shows that month", async ({ page, browser }) => {
  const whole = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
  await open(whole, pageOf(THIRTEENTH), full);
  const wanted = await shown(whole, rows);
  await whole.close();
  await open(page, `/spending?p=month:${THIRTEENTH}-01`, loaded);
  await page
    .locator(`section.breakdown a[href*="${categoryHref(groceries).slice(1)}"]`)
    .first()
    .click();
  await expect(page.locator(".obj")).toContainText("Spent Dec 2025");
  expect(await shown(page, rows)).toEqual(wanted);
  await expect(page.locator(".obj")).toContainText("Last 13 months");
  await expect(bars(page)).toHaveCount(13);
  await page.screenshot({ path: "test-results/shots/thirteenth/page.png" });
  for (const width of [390, 375]) {
    await page.setViewportSize({ width, height: 844 });
    await page.screenshot({ path: `test-results/shots/thirteenth/page-${width}.png` });
  }
});

test("other months keep twelve bars", async ({ page }) => {
  await open(page, pageOf(addMonths(MONTH, -11)), loaded);
  await expect(page.locator(".obj")).toContainText("Last 12 months");
  await expect(bars(page)).toHaveCount(12);
  await expect(page.locator(".obj")).not.toContainText("Spent this month");
});

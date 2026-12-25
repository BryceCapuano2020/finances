import { DEMO_TODAY, historyStart, windowed } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ reducedMotion: "reduce", timezoneId: "UTC" });

const panel = (page: Page) => page.getByRole("complementary", { name: "Rent bill" });
const payments = (page: Page) => panel(page).locator("[data-bill-payment]");

const yearlyRent = () => {
  const demo = demoSnapshot();
  const paid = demo.transactions.filter((t) => t.categoryId === "rent");
  const last = paid.find((t) => t.date === "2026-12-01") as (typeof paid)[number];
  return {
    ...demo,
    schedule: demo.schedule?.map((e) =>
      e.id === "r-rent"
        ? { ...e, anchor: last.date, cadence: { every: "month", interval: 12, day: 1 } as const }
        : e,
    ),
    transactions: [
      ...demo.transactions.filter((t) => t.categoryId !== "rent"),
      ...[2026, 2025, 2024, 2023].map((y) => ({ ...last, id: `rent-${y}`, date: `${y}-12-01` })),
    ],
  };
};

const openBill = async (page: Page, full: ReturnType<typeof yearlyRent>) => {
  const from = historyStart(DEMO_TODAY);
  await openLive(page, "/budget?bill=rent", {
    "GET /api/transactions": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const [first, end] = [asked.get("from") ?? "", asked.get("to") ?? DEMO_TODAY];
      return r.fulfill({ json: full.transactions.filter((t) => t.date >= first && t.date <= end) });
    },
    "GET /api/snapshot": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const since = asked.get("from") ?? from;
      if (since >= from) return r.fulfill({ json: windowed(full, from) });
      const to = asked.get("to") ?? DEMO_TODAY;
      const upTo = { ...full, transactions: full.transactions.filter((t) => t.date <= to) };
      return r.fulfill({ json: { ...windowed(upTo, since), asOf: to } });
    },
  });
  await expect(panel(page)).toBeVisible();
};

test("a yearly bill lists its older payments with their year", async ({ page }) => {
  await openBill(page, yearlyRent());
  await expect(payments(page).locator(".obj-row-main")).toHaveText([
    "Dec 1",
    "Dec 1, 2025",
    "Dec 1, 2024",
    "Dec 1, 2023",
  ]);
});

test("an older payment opens in Transactions", async ({ page }) => {
  await openBill(page, yearlyRent());
  await panel(page).locator('[data-bill-payment="rent-2023"]').click();
  await expect(page).toHaveURL(/#\/spending\/transactions/);
  await expect(page.getByRole("complementary", { name: "Transaction details" })).toBeVisible();
});

test("a bill with six payments loaded reads nothing older", async ({ page }) => {
  const from = historyStart(DEMO_TODAY);
  const older: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    const since = url.searchParams.get("from");
    if (url.pathname === "/api/snapshot" && since && since < from) older.push(since);
  });
  await openLive(page, "/budget?bill=rent", {
    "GET /api/snapshot": (r) => r.fulfill({ json: windowed(demoSnapshot(), from) }),
  });
  await expect(payments(page)).toHaveCount(6);
  await page.waitForLoadState("networkidle");
  expect(older).toEqual([]);
});

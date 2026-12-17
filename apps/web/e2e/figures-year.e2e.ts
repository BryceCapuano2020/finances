import {
  addDays,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  formatNet,
  historyStart,
  type Snapshot,
  type Transaction,
  yearView,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { serve } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const year = (page: Page) => page.locator('section[aria-label="Year"]');
const short = (month: string) =>
  `${new Date(`${month}-01T12:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${month.slice(0, 4)}`;
const figure = (page: Page, label: string) =>
  year(page).locator(".hero-fig", { hasText: label }).locator(".value");

for (const width of [1440, 390]) {
  test.describe(`Year figures at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("Flexible spent, Avg month and month bars equal core yearView", async ({ page }) => {
      const view = yearView(
        demoSnapshot(),
        2030,
        DEMO_TODAY,
        addDays(DEMO_TODAY, -365),
        "2030-12",
        { whole: true },
      );
      expect(formatNet(view.totalCents)).toBe("$11,920");
      expect(formatNet(view.avgCents)).toBe("$1,053");
      await openDemo(page, "/spending?p=month:2030-12-01");
      await expect(figure(page, "Flexible spent")).toHaveText(formatNet(view.totalCents));
      await expect(figure(page, "Avg month")).toHaveText(formatNet(view.avgCents));
      const labels = await year(page)
        .locator(".year-bar")
        .evaluateAll((bars) => bars.map((b) => b.getAttribute("aria-label")));
      expect(labels).toEqual(view.months.map((m) => `${short(m.month)} ${formatNet(m.cents)}`));
    });
  });
}

const TODAY = "2031-01-12";
const base = demoSnapshot();
const spend = (categoryId: string, date: string, cents: number): Transaction => ({
  id: `year-${categoryId}-${date}`,
  accountId: base.accounts[0]?.id ?? "",
  date,
  amountCents: -cents,
  merchant: `Shop ${categoryId}`,
  rawDescription: `SHOP ${categoryId}`,
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});
const twoYears: Snapshot = {
  ...base,
  transactions: [
    spend("groceries", "2030-01-05", 45_000),
    spend("groceries", "2031-01-05", 60_000),
    spend("restaurants", "2030-01-06", 30_000),
    spend("restaurants", "2031-01-06", 30_020),
    spend("shopping", "2030-01-07", 32_000),
    spend("shopping", "2031-01-07", 20_000),
    spend("transit", "2030-01-08", 1_000),
    spend("transit", "2031-01-08", 4_000),
    spend("pets", "2031-01-09", 5_000),
  ],
};

const openTwoYears = async (page: Page) => {
  await page.clock.install({ time: new Date(`${TODAY}T12:00:00Z`) });
  await page.route("**/api/**", async (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === "/api/snapshot") await r.fulfill({ json: twoYears });
    else if (pathname === "/api/transactions") await r.fulfill({ json: twoYears.transactions });
    else await serve(r);
  });
  await page.goto("/#/spending");
  await page.locator("main h1").waitFor();
};

for (const width of [1440, 390]) {
  test.describe(`vs last year at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("rows, values and chips equal core yearView changes", async ({ page }) => {
      const { changes } = yearView(twoYears, 2031, TODAY, historyStart(TODAY), "2031-01");
      expect(changes.map((c) => c.name)).toEqual([
        "Groceries",
        "Shopping",
        "Pets",
        "Public transit",
      ]);
      await openTwoYears(page);
      const table = year(page).locator("table.year-changes");
      await expect(table.locator("thead")).toContainText("vs 2030");
      const rows = table.locator("tbody tr");
      await expect(rows).toHaveCount(changes.length);
      for (const [i, c] of changes.entries()) {
        const row = rows.nth(i);
        await expect(row.locator("th")).toHaveText(c.name);
        await expect(row.locator("td.num")).toHaveText(formatDollars(c.cents));
        await expect(row.locator(".chip")).toHaveText(
          `${c.arrow === "down" ? "Down" : "Up"} ${formatDollars(c.chipCents)}`,
        );
        await expect(row.locator(`.chip svg.lucide-arrow-${c.arrow}`)).toHaveCount(1);
      }
      await expect(rows.first().locator(".chip")).toHaveText("Up $150");
    });

    test("a change under 50 cents shows no row", async ({ page }) => {
      const { changes } = yearView(twoYears, 2031, TODAY, historyStart(TODAY), "2031-01");
      expect(changes.some((c) => c.name === "Restaurants")).toBe(false);
      await openTwoYears(page);
      const table = year(page).locator("table.year-changes");
      await expect(table).toBeVisible();
      await expect(table.getByText("Restaurants")).toHaveCount(0);
    });
  });
}

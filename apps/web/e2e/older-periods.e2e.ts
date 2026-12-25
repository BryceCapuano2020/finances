import {
  addMonths,
  breakdownView,
  DEMO_TODAY,
  demoSnapshot,
  formatNet,
  historyStart,
  monthEnd,
  monthOf,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { expect, type Page, type Route, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const demo = demoSnapshot();
const FIRST_DAY = "2023-03-17";
const FIRST = monthOf(FIRST_DAY);
const OLD = "2024-03";
const EDGE = monthOf(historyStart(DEMO_TODAY));

const yearsBack = (t: Transaction, years: number): Transaction => {
  const day = String(Math.min(28, Number(t.date.slice(8)))).padStart(2, "0");
  return {
    ...t,
    id: `${t.id}-y${years}`,
    date: `${addMonths(monthOf(t.date), -12 * years)}-${day}`,
    amountCents: Math.round(t.amountCents * (1 - years / 20)),
    pending: false,
  };
};

const full: Snapshot = {
  ...demo,
  transactions: [
    ...demo.transactions,
    ...[1, 2, 3, 4].flatMap((years) => demo.transactions.map((t) => yearsBack(t, years))),
  ].filter((t) => t.date >= FIRST_DAY),
};
const loaded = windowed(full, historyStart(DEMO_TODAY));

const monthTotal = (month: string) =>
  formatNet(breakdownView(full, `${month}-01`, monthEnd(month)).totalCents);

type Answer = (route: Route) => Promise<void> | void;

const open = async (
  page: Page,
  path: string,
  history: Answer = (r) => r.fulfill({ json: full }),
) => {
  const reads = { history: 0 };
  await openLive(page, path, {
    "GET /api/snapshot": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      if (asked.has("from")) return r.fulfill({ json: loaded });
      reads.history += 1;
      return history(r);
    },
    "GET /api/transactions": (r) => {
      const asked = new URL(r.request().url()).searchParams;
      const from = asked.get("from") ?? "";
      const to = asked.get("to") ?? "9999";
      return r.fulfill({ json: full.transactions.filter((t) => t.date >= from && t.date <= to) });
    },
  });
  return reads;
};

const title = (page: Page) => page.locator(".period-stepper h1");
const previous = (page: Page) => page.getByRole("button", { name: "Previous period" });
const total = (page: Page) => page.locator("section.breakdown .total");
const waiting = (page: Page) => page.getByRole("status", { name: "Loading" });

test("the current month reads nothing more", async ({ page }) => {
  const reads = await open(page, "/spending");
  await expect(total(page)).toHaveText(monthTotal(monthOf(DEMO_TODAY)));
  expect(reads.history).toBe(0);
});

test("steps back past the loaded rows and reads history once", async ({ page }) => {
  const reads = await open(page, `/spending?p=month:${EDGE}-01`);
  await expect(total(page)).toHaveText(monthTotal(EDGE));
  for (const back of [1, 2, 3]) {
    await previous(page).click();
    await expect(total(page)).toHaveText(monthTotal(addMonths(EDGE, -back)));
  }
  await expect(page.locator(".cal-amt").first()).toBeVisible();
  expect(reads.history).toBe(1);
});

test("stops at the first month with data", async ({ page }) => {
  await open(page, `/spending?p=month:${FIRST}-01`);
  await expect(title(page)).toHaveText("March 2023");
  await expect(total(page)).toHaveText(monthTotal(FIRST));
  await expect(previous(page)).toHaveAttribute("aria-disabled", "true");
  const year = page.locator("section.year-section");
  await expect(year).toContainText("Flexible spent");
  await expect(year).not.toContainText("Avg month");
  await expect(year.locator(".year-avg")).toHaveCount(0);
});

test("opens the year before last", async ({ page }) => {
  await open(page, "/spending");
  await page.getByRole("button", { name: "Year", exact: true }).click();
  await previous(page).click();
  await previous(page).click();
  await expect(title(page)).toHaveText("2024");
  await expect(total(page)).toHaveText(
    formatNet(breakdownView(full, "2024-01-01", "2024-12-31").totalCents),
  );
});

test("Cash flow opens an older month and its category list", async ({ page }) => {
  await open(page, `/spending?view=cashflow&p=month:${OLD}-01`);
  await expect(page.locator(".dash .hero-top")).toContainText(monthTotal(OLD));
  await page.getByRole("button", { name: "Categories" }).click();
  await page.locator("[data-flow-id]", { hasText: "Groceries" }).first().click();
  await expect(page.locator(".flow-stage aside li").first()).toBeVisible();
});

test("shows loading and no figure while history is coming", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await open(page, `/spending?p=month:${OLD}-01`, async (r) => {
    await held;
    await r.fulfill({ json: full });
  });
  await expect(waiting(page)).toBeVisible();
  await expect(page.locator(".dash-body")).toHaveCount(0);
  await expect(title(page)).toHaveText("March 2024");
  release();
  await expect(total(page)).toHaveText(monthTotal(OLD));
  await expect(waiting(page)).toHaveCount(0);
});

test("says a failed read failed, and reads again on Retry", async ({ page }) => {
  let fail = true;
  await open(page, `/spending?view=cashflow&p=month:${OLD}-01`, (r) =>
    fail ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: full }),
  );
  await expect(page.getByRole("alert")).toContainText("Could not load this period");
  await expect(page.locator(".dash-body")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".dash .hero-top")).toContainText(monthTotal(OLD));
});

test("a category opened from an older month shows that month and its rows", async ({ page }) => {
  await open(page, `/spending?p=month:${OLD}-01`);
  await page.locator("section.breakdown a.name").first().click();
  const drawer = page.locator(".obj-panel");
  await expect(drawer).toContainText("Spent Mar 2024");
  await expect(drawer.locator("[data-tx-id]").first()).toBeVisible();
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toHaveCount(0);
});

test("an older row opens in Transactions on its day", async ({ page }) => {
  await open(page, `/spending?p=month:${OLD}-01`);
  await page.locator("section.recent [data-tx-id], section.recent li button").first().click();
  await expect(page).toHaveURL(/spending\/transactions\?tx=.*&from=2024-03-\d\d&to=2024-03-\d\d/);
});

test("Budget still stops at the loaded rows", async ({ page }) => {
  await open(page, `/budget?p=month:${OLD}-01`);
  await expect(page.locator(".month-title h1")).toContainText("2025");
});

test("a merchant known only from an older month keeps its category, with one history read", async ({
  page,
}) => {
  const row = full.transactions.find((t) => monthOf(t.date) === OLD && t.amountCents < -100);
  if (!row) throw new Error("no row");
  const gone = { ...row, id: "gone", merchant: "Gone Shop", rawMerchant: "Gone Shop" };
  const then = {
    ...full,
    transactions: [...full.transactions, { ...gone, amountCents: -990_000 }],
  };
  const reads = await open(page, `/spending?p=month:${OLD}-01`, (r) => r.fulfill({ json: then }));
  await page.locator("section.breakdown a.name").first().click();
  const drawer = page.locator(".obj-panel");
  await drawer.locator("[data-merchant-link]", { hasText: "Gone Shop" }).first().click();
  await expect(page).toHaveURL(/merchant=/);
  const category = full.categories.find((c) => c.id === row.categoryId)?.name ?? "";
  await expect(drawer).toContainText(category);
  await expect(drawer).not.toContainText("CategoryNone");
  expect(reads.history).toBe(1);
});

test("changing a view setting on an older month reads nothing again", async ({ page }) => {
  const reads = await open(page, `/spending?p=month:${OLD}-01`);
  await expect(total(page)).toHaveText(monthTotal(OLD));
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByText("Difference only").click();
  await expect(page.locator("section.hero")).toContainText("Against");
  expect(reads.history).toBe(1);
});

test("an older split line in Breakdown links to its parent on its day", async ({ page }) => {
  const row = full.transactions.find((t) => monthOf(t.date) === OLD && t.amountCents < -100);
  if (!row) throw new Error("no row");
  const part = Math.round(row.amountCents / 2);
  const split: Snapshot = {
    ...full,
    transactions: full.transactions.map((t) =>
      t.id === row.id
        ? {
            ...t,
            splits: [
              { categoryId: null, amountCents: part },
              { categoryId: t.categoryId, amountCents: t.amountCents - part },
            ],
          }
        : t,
    ),
  };
  await open(page, `/spending?p=month:${OLD}-01`, (r) => r.fulfill({ json: split }));
  await page.getByRole("button", { name: /Uncategorized|Other/ }).click();
  await expect(page.locator("section.breakdown a.tx-link").first()).toHaveAttribute(
    "href",
    `#/spending/transactions?tx=${encodeURIComponent(row.id)}&from=${row.date}&to=${row.date}`,
  );
});

test("a month that is not a month leaves a category's bars on the last year", async ({ page }) => {
  const groceries = full.categories.find((c) => c.name === "Groceries")?.id;
  await open(page, `/spending?categoryPage=${groceries}&month=2024-3`);
  const bars = page.locator(".obj-chart-wrap button[aria-label]");
  await expect(bars.last()).toHaveAttribute("aria-label", /Dec 2026/);
});

test("a person opened on an old month reads the older rows once", async ({ page }) => {
  const searches: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).searchParams.has("text")) searches.push(r.url());
  });
  const reads = await open(page, `/?month=${OLD}&person=Dana%20Brooks`);
  await expect(page.locator("[data-person-transactions] .tx-main").first()).toBeVisible();
  expect(reads.history).toBe(1);
  expect(searches).toEqual([]);
});

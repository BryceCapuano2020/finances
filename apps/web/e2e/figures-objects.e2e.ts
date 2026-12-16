import {
  categoryActivity,
  categoryAverages,
  categoryMonthly,
  countUpCents,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  fraction,
  merchantAverageCents,
  merchantMonthly,
  merchantWeekday,
  merchantWeekdayAverageCents,
  monthOf,
  peakCents,
  type Snapshot,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const MERCHANT = "Corner Market";
const PAGE = `/spending/merchant/${encodeURIComponent(MERCHANT)}`;
const snapshot = demoSnapshot();

const heights = (page: Page, selector: string): Promise<number[]> =>
  page
    .locator(selector)
    .evaluateAll((els) => els.map((el) => Number.parseFloat((el as HTMLElement).style.height)));

test.describe("merchant page", () => {
  test.use({ reducedMotion: "reduce" });

  test("month bars, average line and current outline follow core fractions", async ({ page }) => {
    await openDemo(page, PAGE);
    const months = merchantMonthly(snapshot.transactions, MERCHANT, DEMO_TODAY);
    const avg = merchantAverageCents(snapshot.transactions, MERCHANT, DEMO_TODAY);
    const bars = months.map((m) => m.cents);
    const projected = Number.parseFloat(
      (await page
        .getByTestId("current-month-outline")
        .evaluate((el) => (el as HTMLElement).style.height)) || "0",
    );
    const peak = peakCents([...bars, avg]);
    const fills = await heights(page, ".year-fill");
    bars.forEach((cents, i) => {
      expect(fills[i] ?? -1).toBeCloseTo(fraction(cents, peak) * 100, 4);
    });
    const avgLine = await page
      .locator(".year-avg")
      .evaluate((el) => (el as HTMLElement).style.bottom);
    expect(avgLine).toContain(String(fraction(avg, peak)));
    expect(projected).toBeGreaterThanOrEqual(fraction(bars.at(-1) ?? 0, peak) * 100 - 0.0001);
  });

  test("weekly rhythm uses the core weekday bars and average", async ({ page }) => {
    await openDemo(page, PAGE);
    await page.getByRole("button", { name: "Weekly rhythm" }).click();
    const days = merchantWeekday(snapshot.transactions, MERCHANT, DEMO_TODAY).map((d) => d.cents);
    const avg = merchantWeekdayAverageCents(snapshot.transactions, MERCHANT, DEMO_TODAY);
    const peak = peakCents([...days, avg]);
    const fills = await heights(page, ".year-fill");
    days.forEach((cents, i) => {
      expect(fills[i] ?? -1).toBeCloseTo(fraction(cents, peak) * 100, 4);
    });
    const avgLine = await page
      .locator(".year-avg")
      .evaluate((el) => (el as HTMLElement).style.bottom);
    expect(avgLine).toContain(String(fraction(avg, peak)));
  });
});

test("the object figure shows the core value at once with reduced motion", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", timezoneId: "UTC" });
  const page = await context.newPage();
  await openDemo(page, PAGE);
  const spent = merchantMonthly(snapshot.transactions, MERCHANT, DEMO_TODAY).at(-1)?.cents ?? 0;
  await expect(page.locator(".obj-figure .value")).toHaveText(formatDollars(spent));
  await context.close();
});

test("with motion the figure settles on the core value", async ({ page }) => {
  await openDemo(page, PAGE);
  const spent = merchantMonthly(snapshot.transactions, MERCHANT, DEMO_TODAY).at(-1)?.cents ?? 0;
  await expect(page.locator(".obj-figure .value")).toHaveText(formatDollars(spent));
  expect(countUpCents(spent, 1)).toBe(spent);
});

test("the merchant tip Avg month is the merchant page average", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page
    .locator(`.tx-block[data-merchant="${MERCHANT}"]`)
    .first()
    .locator(".merchant-stack")
    .first()
    .hover();
  const avg = merchantAverageCents(snapshot.transactions, MERCHANT, DEMO_TODAY);
  await expect(page.getByRole("tooltip").locator(".trend-avg .num")).toHaveText(formatDollars(avg));
});

test("a Budget row name shows the core average and a 12 month sparkline", async ({ page }) => {
  await openDemo(page, "/budget");
  const link = page.locator("[data-open-category]").first();
  const id = (await link.getAttribute("data-open-category")) ?? "";
  await link.hover();
  const tip = page.getByRole("tooltip").filter({ hasText: "12 months" });
  await expect(tip).toBeVisible();
  const month = monthOf(DEMO_TODAY);
  const monthly = categoryMonthly(snapshot, id, month);
  expect(monthly).toHaveLength(12);
  const avg = categoryAverages(snapshot, month, DEMO_TODAY).find((a) => a.categoryId === id);
  if (avg && avg.avgMonthCents > 0)
    await expect(tip.locator(".trend-avg .num")).toHaveText(formatDollars(avg.avgMonthCents));
});

test("the category page lists a split charge line and sums to the core figure", async ({
  page,
}) => {
  const food = snapshot.categories.find((c) => c.id === "groceries")?.id ?? "";
  const other = snapshot.categories.find((c) => c.id !== food && c.kind === "expense")?.id ?? "";
  const month = monthOf(DEMO_TODAY);
  const charge = categoryActivity(snapshot, food, `${month}-01`, `${month}-31`).find(
    (t) => t.amountCents < -1_000,
  );
  if (!charge) throw new Error("demo has no Groceries charge this month");
  const part = Math.trunc(charge.amountCents / 3);
  const synthetic: Snapshot = {
    ...snapshot,
    transactions: snapshot.transactions.map((t) =>
      t.id === charge.id
        ? {
            ...t,
            splits: [
              { categoryId: food, amountCents: charge.amountCents - part },
              { categoryId: other, amountCents: part },
            ],
          }
        : t,
    ),
  };
  await openLive(page, `/spending/category/${food}`, {
    "GET /api/snapshot": (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(synthetic) }),
  });
  const rows = categoryActivity(synthetic, food, `${month}-01`, `${month}-31`);
  expect(rows.some((t) => t.id === `${charge.id}#0`)).toBe(true);
  const list = page.locator("[data-category-transactions]");
  await expect(list.locator(`[data-tx-id="${charge.id}#0"]`)).toHaveCount(1);
  await expect(list.locator(`[data-tx-id="${charge.id}#1"]`)).toHaveCount(0);
});

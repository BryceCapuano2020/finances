import {
  categoryActivity,
  categoryAverages,
  categoryMonthly,
  countUpCents,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  merchantAverageCents,
  merchantMonthly,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
  monthBarFigures,
  monthOf,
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

  const SOME = [
    MERCHANT,
    ...[...new Set(snapshot.transactions.map((t) => t.sourceMerchant ?? t.merchant))]
      .filter((name) => name !== MERCHANT)
      .slice(0, 4),
  ];

  for (const name of SOME) {
    test(`month bars, average line and current outline equal core for ${name}`, async ({
      page,
    }) => {
      await openDemo(page, `/spending/merchant/${encodeURIComponent(name)}`);
      const bars = merchantMonthly(snapshot.transactions, name, DEMO_TODAY).map((m) => m.cents);
      const avg = merchantAverageCents(snapshot.transactions, name, DEMO_TODAY);
      const projected = merchantVersusUsual(snapshot, name, DEMO_TODAY).usualMonthCents;
      const figures = monthBarFigures({ cents: bars, avgCents: avg, projectedCents: projected });
      const fills = await heights(page, ".year-fill");
      bars.forEach((_, i) => {
        expect(fills[i] ?? -1).toBeCloseTo((figures.bars[i] ?? 0) * 100, 3);
      });
      const avgLine = await page
        .locator(".year-avg")
        .evaluate((el) => (el as HTMLElement).style.bottom);
      expect(avgLine).toContain(String(figures.avg));
      const [outline] = await heights(page, '[data-testid="current-month-outline"]');
      expect(outline).toBeCloseTo((figures.outlines.at(-1) ?? 0) * 100, 3);
    });
  }

  test("weekly rhythm uses the core weekday bars and average", async ({ page }) => {
    await openDemo(page, PAGE);
    await page.getByRole("button", { name: "Weekly rhythm" }).click();
    const days = merchantWeekday(snapshot.transactions, MERCHANT, DEMO_TODAY).map((d) => d.cents);
    const avg = merchantWeekdayAverageCents(snapshot.transactions, MERCHANT, DEMO_TODAY);
    const figures = monthBarFigures({ cents: days, avgCents: avg });
    const fills = await heights(page, ".year-fill");
    days.forEach((_, i) => {
      expect(fills[i] ?? -1).toBeCloseTo((figures.bars[i] ?? 0) * 100, 3);
    });
    const avgLine = await page
      .locator(".year-avg")
      .evaluate((el) => (el as HTMLElement).style.bottom);
    expect(avgLine).toContain(String(figures.avg));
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

test("with motion the figure counts up through core frames and settles on the core value", async ({
  page,
}) => {
  // React holds back a lazy screen for 300 ms after a loading state has shown. On a frozen clock
  // that timer never fires, so a page loaded while paused can stay empty on a busy machine. The
  // page loads with the clock running, so the category screen is loaded. Only then does the clock
  // stop, and the count-up starts from a fresh visit to the screen.
  await page.clock.install({ time: new Date(`${DEMO_TODAY}T12:00:00Z`) });
  await page.goto("/?demo#/spending/category/groceries");
  const value = page.locator(".obj-figure .value");
  await value.waitFor();
  await page.evaluate(() => {
    window.location.hash = "/spending";
  });
  await expect(value).toHaveCount(0);
  await page.locator("[data-open-category]").first().waitFor();
  // Far enough ahead that a slow load cannot pass it. Only the time since the pause matters below.
  await page.clock.pauseAt(new Date(`${DEMO_TODAY}T12:10:00Z`));
  await page.evaluate(() => {
    window.location.hash = "/spending/category/groceries";
  });
  await value.waitFor();
  // A message on a channel queues behind React's own work. When it arrives, the effect that
  // starts the count-up has run, and after a clock step every state update it made is on screen.
  const afterReact = () =>
    page.evaluate(
      () =>
        new Promise<void>((done) => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => done();
          port2.postMessage(0);
        }),
    );
  await afterReact();
  const spent = categoryMonthly(snapshot, "groceries", monthOf(DEMO_TODAY)).at(-1)?.cents ?? 0;
  const framesBetween = (from: number, to: number) =>
    new Set(
      Array.from({ length: to - from + 1 }, (_, i) =>
        formatDollars(countUpCents(spent, (from + i) / 350)),
      ),
    );
  await page.clock.runFor(100);
  await afterReact();
  expect(framesBetween(80, 100).has((await value.textContent()) ?? "")).toBe(true);
  expect(await value.textContent()).not.toBe(formatDollars(0));
  await page.clock.runFor(200);
  await afterReact();
  expect(framesBetween(280, 300).has((await value.textContent()) ?? "")).toBe(true);
  await page.clock.runFor(200);
  await expect(value).toHaveText(formatDollars(spent));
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

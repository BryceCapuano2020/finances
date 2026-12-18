import {
  type BreakdownSlice,
  breakdownView,
  calendarView,
  countedSpentCents,
  DEMO_TODAY,
  dayTotals,
  demoSnapshot,
  formatCents,
  formatNet,
  paybackNet,
  type Snapshot,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { netInDemoSnapshot } from "../src/fixtures.ts";
import { openDemo, openNetInDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

const MONTH = "2026-12";
const snapshot = demoSnapshot();

const spentValue = (page: Page) => page.locator('.hero-fig:has-text("Spent in") .value');

const listedIds = (page: Page) =>
  page
    .locator("main .card [data-tx-id]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id") ?? ""));

const sliceOf = (slices: BreakdownSlice[], id: string): BreakdownSlice | undefined =>
  slices.flatMap((s) => [s, ...(s.inside ?? [])]).find((s) => s.categoryId === id);

const breakdownCents = (s: Snapshot, id: string): number =>
  sliceOf(breakdownView(s, `${MONTH}-01`, `${MONTH}-31`, { whole: false }).slices, id)?.cents ??
  Number.NaN;

const breakdownAmount = async (page: Page, demo: string, name: string) => {
  await page.goto(`/?${demo}#/spending?p=month:${MONTH}-01`);
  await page.locator("main h1").waitFor();
  const breakdown = page.locator('section[aria-label="Breakdown"]');
  const row = breakdown.locator(`li[data-category="${name}"]`);
  await expect(breakdown).toBeVisible();
  if (!(await row.isVisible())) await breakdown.getByRole("button", { name: "Other" }).click();
  return row.locator(":scope > .amount");
};

test("check 8: Spent in Dec 2026 for Groceries equals core and the Breakdown row", async ({
  page,
}) => {
  await openDemo(page, `/spending/transactions?cat=groceries&counted=${MONTH}`);
  await expect(page.locator("main .card [data-tx-id]").first()).toBeVisible();
  const cents = countedSpentCents(snapshot, await listedIds(page), MONTH);
  await expect(spentValue(page)).toHaveText(formatNet(cents));
  await expect(spentValue(page)).not.toHaveClass(/pos/);
  expect(cents).toBe(breakdownCents(snapshot, "groceries"));
  const breakdown = await breakdownAmount(page, "demo", "Groceries");
  await expect(breakdown).toHaveText(formatNet(cents));
});

test("check 9: a category that nets money in reads +$725 in the money in tone, as Breakdown", async ({
  page,
}) => {
  const netIn = netInDemoSnapshot();
  await openNetInDemo(page, `/spending/transactions?cat=shopping&counted=${MONTH}`);
  await expect(page.locator("main .card [data-tx-id]").first()).toBeVisible();
  const cents = countedSpentCents(netIn, await listedIds(page), MONTH);
  expect(formatNet(cents)).toBe("+$725");
  expect(cents).toBe(breakdownCents(netIn, "shopping"));
  await expect(spentValue(page)).toHaveText("+$725");
  await expect(spentValue(page)).toHaveClass(/pos/);
  const breakdown = await breakdownAmount(page, "demo=net-in", "Shopping");
  await expect(breakdown).toHaveText("+$725");
  await expect(breakdown).toHaveClass(/pos/);
});

test("check 10: each December day header equals core dayTotals and the calendar day", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  const calendar = new Map(
    calendarView(snapshot, MONTH, DEMO_TODAY).days.map((d) => [d.date, d.spentCents]),
  );
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const days = page.locator(`main .card section[aria-label^="${MONTH}"]`);
  await expect(days.first()).toBeVisible();
  const dates = await days.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  expect(dates.length).toBeGreaterThan(5);
  for (const date of dates) {
    const section = page.locator(`main .card section[aria-label="${date}"]`);
    const ids = await section
      .locator("[data-tx-id]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id") ?? ""));
    const rows = ids.flatMap((id) => byId.get(id) ?? []);
    const cents = dayTotals(snapshot, rows).totals.get(date ?? "") ?? 0;
    expect(cents).toBe(calendar.get(date ?? ""));
    const head = section.locator(".day-head .num");
    if (cents === 0) await expect(head).toHaveCount(0);
    else await expect(head).toHaveText(formatNet(cents));
  }
});

test("check 10: a split row is marked counted in part and its day counts only that part", async ({
  page,
}) => {
  const charge = snapshot.transactions.find((t) => t.id === "t544");
  if (!charge) throw new Error("demo row t544 is missing");
  const split = {
    ...charge,
    amountCents: -10_000,
    splits: [
      { categoryId: charge.categoryId, amountCents: -6_000 },
      { categoryId: "transfer", amountCents: -4_000 },
    ],
  };
  const synthetic: Snapshot = {
    ...snapshot,
    transactions: snapshot.transactions.map((t) => (t.id === charge.id ? split : t)),
  };
  const body = (value: unknown) => ({
    contentType: "application/json",
    body: JSON.stringify(value),
  });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill(body(synthetic)),
    "GET /api/transactions": (r) => r.fulfill(body(synthetic.transactions)),
  });
  const section = page.locator(`main .card section[aria-label="${charge.date}"]`);
  const row = section.locator(`[data-tx-id="${charge.id}"]`);
  await expect(row).toHaveAttribute("data-counted", "net");
  const ids = await section
    .locator("[data-tx-id]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id") ?? ""));
  const shown = dayTotals(
    synthetic,
    synthetic.transactions.filter((t) => ids.includes(t.id)),
  );
  expect(shown.rows.get(charge.id)).toBe(-6_000);
  expect(shown.partial.has(charge.id)).toBe(true);
  await expect(row.locator(".num.r")).toHaveText(formatNet(10_000));
  await expect(section.locator(".day-head .num")).toHaveText(
    formatNet(shown.totals.get(charge.date) ?? 0),
  );
  const calendar = calendarView(synthetic, MONTH, DEMO_TODAY).days.find(
    (d) => d.date === charge.date,
  );
  expect(shown.totals.get(charge.date)).toBe(calendar?.spentCents);
});

test.describe("check 11: the Gear Depot charge shows one core paybackNet everywhere", () => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const gear = byId.get("t-gear");
  if (!gear) throw new Error("demo row t-gear is missing");
  const net = paybackNet(gear, snapshot.paybackLinks ?? [], byId);
  if (!net) throw new Error("t-gear has no confirmed payback");
  const paid = `Paid back ${formatCents(net.paybackCents)}`;
  const panelText = [
    `Net cost ${formatCents(net.netCents)}`,
    `Gross ${formatCents(net.grossCents)}, paid back ${formatCents(net.paybackCents)}`,
  ];

  test("core gives $120, $45 and $75", () => {
    expect([net.grossCents, net.paybackCents, net.netCents]).toEqual([12_000, 4_500, 7_500]);
  });

  test("Transactions row", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const row = page.locator('main .card [data-tx-id="t-gear"]');
    await expect(row.locator(".chip")).toHaveText(paid);
    await expect(row.locator(".num.r")).toContainText(formatCents(net.grossCents));
    await expect(row.locator(".net-line")).toHaveText(`Net${formatCents(net.netCents)}`);
  });

  test("Transactions panel", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator('main .card [data-tx-id="t-gear"] .tx-main').click();
    const cost = page.locator(".drawer .net-cost");
    await cost.locator("summary").click();
    for (const text of panelText) await expect(cost).toContainText(text);
  });

  test("Cash flow drawer", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    await page.getByRole("button", { name: "Categories" }).click();
    await page.locator('.sankey-node[data-id="cat:shopping"]').click();
    await page
      .locator(".flow-tx li [data-tx-open]")
      .filter({ hasText: "Gear Depot" })
      .first()
      .click();
    const cost = page.locator(".drawer .net-cost");
    await cost.locator("summary").click();
    for (const text of panelText) await expect(cost).toContainText(text);
  });

  test("Review card", async ({ page }) => {
    await openDemo(page, "/review");
    const card = page.locator(".rv-card").first();
    const title = card.locator("h2");
    for (let i = 0; i < 60 && !((await title.textContent()) ?? "").includes("Gear Depot"); i++)
      await page.keyboard.press("j");
    await expect(title).toContainText("Gear Depot");
    await expect(card.locator(".rv-chip", { hasText: "Paid back" })).toHaveText(paid);
  });
});

test("check 11 at phone width: the row keeps the same paid back and net", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page, "/spending/transactions");
  const row = page.locator('main .card [data-tx-id="t-gear"]');
  await expect(row.locator(".chip")).toHaveText("Paid back $45");
  await expect(row.locator(".net-line")).toHaveText("Net$75");
});

test("847: a person payment that does not count looks different, so a day adds up", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  const section = page.locator('main .card section[aria-label="2030-12-09"]');
  const dana = section.locator('[data-tx-id="t-dana"]');
  await expect(dana).toHaveAttribute("data-counted", "none");
  await expect(dana.locator(".num.r")).toHaveClass(/muted/);
  const counted = section.locator('[data-tx-id]:not([data-counted="none"])');
  const ids = await counted.evaluateAll((els) => els.map((el) => el.getAttribute("data-tx-id")));
  const day = dayTotals(
    snapshot,
    snapshot.transactions.filter((t) => t.date === "2030-12-09"),
  );
  const sum = ids.reduce((total, id) => total - (day.rows.get(id ?? "") ?? 0), 0);
  expect(sum).toBe(day.totals.get("2030-12-09"));
  await expect(section.locator(".day-head .num")).toHaveText(formatNet(sum));
});

test("847: in Group by Category an uncounted row is marked the same way", async ({ page }) => {
  await openDemo(page, "/spending/transactions?group=category");
  const group = page.locator('main .card section[aria-label="Uncategorized"]');
  await expect(group.locator('[data-tx-id="t-dana"]')).toHaveAttribute("data-counted", "none");
});

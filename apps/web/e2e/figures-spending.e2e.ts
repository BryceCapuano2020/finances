import {
  addDays,
  type BarSlice,
  breakdownView,
  comparePeriod,
  DEMO_TODAY,
  differenceCents,
  flexibleShownCents,
  formatDollars,
  formatNet,
  formatSigned,
  gapChart,
  gapSeries,
  heroFigures,
  includedFlexible,
  landedCurve,
  paceAxis,
  paceChart,
  periodOf,
  pinProjected,
  pinSpent,
  projectedCurve,
  projectedFlexibleCents,
  type Snapshot,
} from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { pointsPath } from "../src/charts/path.ts";
import { demoSnapshot, netInDemoSnapshot } from "../src/fixtures.ts";
import { openDemo, openNetInDemo } from "./helpers.ts";

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const MONTH = "2026-12";
const period = periodOf("month", `${MONTH}-01`);
const historyFrom = addDays(DEMO_TODAY, -365);
const snapshot = demoSnapshot() as unknown as Snapshot;
const exact = comparePeriod(includedFlexible(snapshot), period, DEMO_TODAY, "usual", historyFrom);
const pace = pinSpent(exact, flexibleShownCents(snapshot, MONTH));
const today = pace.current.length - 1;
const projected = pinProjected(
  projectedFlexibleCents(snapshot, MONTH, DEMO_TODAY, "usual", historyFrom),
  exact,
  pace,
) as number;
const landed = landedCurve(projectedCurve(pace.current, pace.reference) ?? [], projected);
const planCents = heroFigures(snapshot, MONTH, DEMO_TODAY).flexPlanCents;

const scaled = (points: { x: number; y: number }[]) =>
  pointsPath(points.map((p) => ({ x: p.x * 1000, y: p.y * 100 })));

const hero = (page: Page) => page.locator('section[aria-label="Spending pace"]');

// The compare chip left the strip (2026-12-21). The same gap shows in the Against view.
const expectGap = async (page: Page, index: number) =>
  expect(hero(page).locator(".hero-number")).toHaveText(
    formatSigned(differenceCents(pace.current[index] ?? 0, pace.reference[index] ?? 0)),
  );

test("the Against figure reads core differenceCents today and on a hovered day", async ({
  page,
}) => {
  await openDemo(page, `/spending?p=month:${MONTH}-01`);
  await hero(page).getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  await page.keyboard.press("Escape");
  await expectGap(page, today);
  const plot = hero(page).locator(".spend-plot");
  await plot.focus();
  for (const _ of [1, 2, 3]) await page.keyboard.press("ArrowLeft");
  await expect(plot).toHaveAttribute("aria-valuenow", String(today - 3));
  await expectGap(page, today - 3);
});

test("the projection lands on core projectedCents", async ({ page }) => {
  await openDemo(page, `/spending?p=month:${MONTH}-01`);
  expect(landed.at(-1)).toBe(projected);
  await expect(hero(page).locator(".spend-end", { hasText: "Projected" }).locator("b")).toHaveText(
    formatNet(projected),
  );
});

test("the pace lines are the core paceChart points", async ({ page }) => {
  await openDemo(page, `/spending?p=month:${MONTH}-01`);
  const axis = paceAxis([...pace.current, ...pace.reference, ...landed], planCents);
  const chart = paceChart({
    current: pace.current,
    reference: pace.reference,
    projection: landed,
    axis,
    planCents,
  });
  await expect(hero(page).locator("path.spend-line")).toHaveAttribute("d", scaled(chart.line));
  await expect(hero(page).locator("path.spend-ref")).toHaveAttribute(
    "d",
    scaled(chart.referenceLine),
  );
  await expect(hero(page).locator("path.spend-proj")).toHaveAttribute(
    "d",
    scaled(chart.projection ?? []),
  );
});

test("the difference line is the core gapChart points", async ({ page }) => {
  await openDemo(page, `/spending?p=month:${MONTH}-01`);
  await hero(page).getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  await page.keyboard.press("Escape");
  const gap = gapSeries(pace.current, pace.reference, true);
  const length = Math.max(pace.reference.length, pace.current.length, 2);
  const chart = gapChart(gap.line, gap.projection, length);
  await expect(hero(page).locator("path.spend-line")).toHaveAttribute("d", scaled(chart.line));
  await expect(hero(page).locator("path.spend-proj")).toHaveAttribute(
    "d",
    scaled(chart.projection ?? []),
  );
});

const widthOf = (bar: Locator) =>
  bar.evaluate((el) => Number.parseFloat((el as HTMLElement).style.width));

const tintOf = (bar: Locator) =>
  bar.evaluate((el) => Number((el as HTMLElement).style.background.match(/(\d+)%/)?.[1]));

const decemberOf = (source: Snapshot) =>
  breakdownView(source, `${MONTH}-01`, `${MONTH}-31`, { whole: true }).slices;

const expectBars = async (page: Page, slices: BarSlice[]) => {
  const rows = page.locator("section.breakdown > ul > li");
  await expect(rows).toHaveCount(slices.length);
  const tints: number[] = [];
  for (const [i, slice] of slices.entries()) {
    const row = rows.nth(i);
    await expect(row).toHaveAttribute("data-category", slice.name);
    const bar = row.locator(":scope > .bar-track > .bar-fill");
    if (slice.fill <= 0) {
      await expect(bar).toHaveCount(0);
      continue;
    }
    expect(Math.abs((await widthOf(bar)) - slice.fill * 100)).toBeLessThan(0.01);
    tints[slice.rank] = await tintOf(bar);
  }
  const shown = tints.filter((t) => t !== undefined);
  expect(shown).toEqual([...shown].sort((a, b) => b - a));
};

for (const width of [1440, 390]) {
  test(`Breakdown bars follow core fill and rank at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, `/spending?p=month:${MONTH}-01`);
    const slices = decemberOf(snapshot);
    await expectBars(page, slices);
    const other = slices.at(-1);
    expect(other?.categoryId).toBeNull();
    expect(other?.name).toBe("Other");
    const otherRow = page.locator('section.breakdown > ul > li[data-category="Other"]');
    await otherRow.locator(":scope > button.more").click();
    const inside = otherRow.locator(".inside > li");
    await expect(inside).toHaveCount(other?.inside?.length ?? 0);
    for (const [i, row] of (other?.inside ?? []).entries()) {
      const bar = inside.nth(i).locator(":scope > .bar-track > .bar-fill");
      if (row.fill <= 0) await expect(bar).toHaveCount(0);
      else expect(Math.abs((await widthOf(bar)) - row.fill * 100)).toBeLessThan(0.01);
    }
  });
}

test("a category that nets money in draws no bar", async ({ page }) => {
  await openNetInDemo(page, `/spending?p=month:${MONTH}-01`);
  const slices = decemberOf(netInDemoSnapshot() as unknown as Snapshot);
  expect(slices.some((s) => s.fill < 0)).toBe(true);
  await expectBars(page, slices);
});

test("Plan minus Flexible spent equals the to spend line on the hero", async ({ page }) => {
  await openDemo(page, "/spending");
  const card = hero(page);
  const dollars = (text: string) => Number(text.replace(/[^0-9]/g, ""));
  const plan = dollars(await card.locator("span.spend-end.plan").innerText());
  const spent = dollars(await card.locator("h2.hero-number").innerText());
  await expect(card.locator(".strip-flex .strip-sub span").first()).toHaveText(
    `${formatDollars((plan - spent) * 100)} to spend`,
  );
});

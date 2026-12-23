import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scopeSnapshot } from "../agent/scope.ts";
import { categoryAverages } from "../budget/averages.ts";
import { categoryPace } from "../budget/category-view.ts";
import { breakdownView } from "../budget/hero.ts";
import { windowed } from "../budget/older.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { comparePeriod, periodCompareAvailability } from "../period/compare.ts";
import { clampPeriod, type PeriodKind, periodLimits, periodOf } from "../period/period.ts";
import { dateArb, holds, snapshotArb } from "../testkit/snapshot.ts";
import { cashFlowViews } from "./cash-flow.ts";

const categories = [
  category({ id: "food" }),
  category({ id: "car" }),
  category({ id: "rent", variability: "fixed" }),
  category({ id: "pay", kind: "income", variability: null }),
  category({ id: "moves", kind: "transfer", variability: null }),
];

const row = (date: string, cents: number, categoryId: string, over: Partial<Transaction> = {}) =>
  tx({ id: `${categoryId}-${date}-${cents}`, date, amountCents: cents, categoryId, ...over });

const months = Array.from({ length: 36 }, (_, i) => addMonths("2024-01", i));

const steady = months.flatMap((m, i) => [
  row(`${m}-03`, 300_000 + i * 100, "pay"),
  row(`${m}-12`, -40_000 - i * 333, "food"),
  row(`${m}-29`, -9_900 - i * 71, "car"),
  ...(m === "2024-05" ? [row(`${m}-20`, -5_000, "food", { countAsSpending: false })] : []),
]);

const household = (extra: Transaction[] = [], rows = steady): Snapshot =>
  withSnapshot({ asOf: "2026-12-20", categories, transactions: [...rows, ...extra] });

const viewsOf = (snapshot: Snapshot, kind: PeriodKind, date: string, today = "2026-12-20") => {
  const { start, end } = periodOf(kind, date);
  return cashFlowViews(snapshot, start, end, today, { whole: false });
};

const same = (full: Snapshot, from: string, kind: PeriodKind, date: string) =>
  expect(viewsOf(windowed(full, from), kind, date)).toEqual(viewsOf(full, kind, date));

describe("cash flow before the loaded rows", () => {
  it.each([
    ["one loaded month", "2025-12-01"],
    ["eleven loaded months", "2025-02-01"],
    ["no loaded month", "2026-03-01"],
  ])("shows a whole year with %s", (_, from) => same(household(), from, "year", "2025-06-01"));

  it.each([
    ["week", "2025-12-29"],
    ["week", "2026-01-05"],
    ["month", "2026-01-01"],
    ["month", "2026-03-01"],
    ["day", "2026-01-01"],
    ["year", "2026-01-01"],
  ] as const)("shows the %s of %s at the edge", (kind, date) =>
    same(
      household([row("2025-12-30", -2_500, "food"), row("2025-12-31", 7_000, "pay")]),
      "2026-01-01",
      kind,
      date,
    ),
  );

  it("counts income that is all before the edge", () => {
    const early = steady.filter((t) => t.categoryId !== "pay" || t.date < "2025-12-01");
    same(household([], early), "2025-12-01", "year", "2025-01-01");
    same(household([], early), "2025-12-01", "month", "2026-01-01");
  });

  it("leaves out a transfer pair across the edge and nets a payback across it", () => {
    const moved = household([
      row("2025-11-30", -80_000, "moves"),
      row("2025-12-01", 80_000, "moves", { accountId: "a2" }),
      row("2025-11-29", -20_000, "food", { id: "charge" }),
      row("2025-12-02", 15_000, "food", { id: "back" }),
      row("2025-10-10", -6_000, "car", { id: "old-charge" }),
      row("2025-10-11", 6_500, "pay", { id: "old-back" }),
    ]);
    const full = {
      ...moved,
      paybackLinks: [
        { id: "l1", chargeId: "charge", paybackId: "back", confirmed: true },
        { id: "l2", chargeId: "old-charge", paybackId: "old-back", confirmed: true },
      ],
    };
    same(full, "2025-12-01", "year", "2025-01-01");
    same(full, "2025-12-01", "month", "2025-12-01");
  });

  it("gives Breakdown the older days of a week at the edge", () => {
    const full = household([row("2025-12-30", -2_500, "food")]);
    const total = (s: Snapshot) => breakdownView(s, "2025-12-29", "2026-01-04").totalCents;
    expect(total(windowed(full, "2026-01-01"))).toBe(total(full));
  });

  it("averages the Budget month over the older months", () => {
    const full = household();
    expect(categoryAverages(windowed(full, "2025-12-01"), "2026-01", "2026-12-20")).toEqual(
      categoryAverages(full, "2026-01", "2026-12-20"),
    );
  });

  it("averages a category page at the edge from the months before", () => {
    const full = household();
    const pace = (s: Snapshot) => categoryPace(s, "food", "2026-01", "2026-12-20").avgMonthCents;
    expect(pace(windowed(full, "2025-12-01"))).toBe(pace(full));
  });

  it("judges the savings rate by income from before the edge", () => {
    const rows = [
      row("2025-11-15", 9_000_000, "pay"),
      row("2026-01-02", 1_000, "pay"),
      row("2026-01-03", -500, "food"),
    ];
    const full = household([], rows);
    expect(viewsOf(full, "month", "2026-01-01").soFar.headline.ratePercent).toBeNull();
    same(full, "2026-01-01", "month", "2026-01-01");
  });

  it("offers no usual year when history starts after its first day", () => {
    const rows = steady.filter((t) => t.date >= "2025-01-05");
    const full = household([], rows);
    const year = periodOf("year", "2026-12-20");
    const usual = (s: Snapshot) => periodCompareAvailability(s, year, "2026-12-20").usual;
    expect(usual(windowed(full, "2026-06-01"))).toBe(usual(full));
  });

  const rent = months.map((m) => row(`${m}-01`, -100_000, "rent"));
  const late = ["09", "10", "11"].map((m) => row(`2026-${m}-25`, -30_000, "food"));
  const old = row("2024-01-05", -100, "food", { accountId: "hidden" });

  it("starts the flexible months at the first flexible row", () => {
    const full = household([], [...rent, ...late]);
    const loaded = windowed(full, "2026-01-01");
    expect(viewsOf(loaded, "month", "2026-12-01")).toEqual(viewsOf(full, "month", "2026-12-01"));
  });

  it("starts an account's months at its own first row", () => {
    const full = household([], [old, ...late]);
    const seen = (s: Snapshot) =>
      categoryAverages(
        scopeSnapshot(s, (id) => id !== "hidden"),
        "2026-12",
        "2026-12-20",
      );
    expect(seen(windowed(full, "2026-01-01"))).toEqual(seen(full));
  });

  it("compares this year with the usual year", () => {
    const full = household();
    const loaded = windowed(full, "2025-12-01");
    const year = periodOf("year", "2026-12-20");
    expect(periodCompareAvailability(loaded, year, "2026-12-20").usual).toBe(true);
    expect(comparePeriod(loaded, year, "2026-12-20", "usual")).toEqual(
      comparePeriod(full, year, "2026-12-20", "usual"),
    );
  });

  it("leaves the older money of an account the caller may not see out of the sum", () => {
    const full = household([
      row("2025-03-03", 900_000, "pay", { accountId: "hidden" }),
      row("2025-12-30", -1_000, "food", { accountId: "hidden" }),
    ]);
    const open = scopeSnapshot(windowed(full, "2026-01-01"), (id) => id !== "hidden");
    const visible = scopeSnapshot(full, (id) => id !== "hidden");
    expect(viewsOf(open, "year", "2025-01-01")).toEqual(viewsOf(visible, "year", "2025-01-01"));
    expect(viewsOf(open, "week", "2025-12-29")).toEqual(viewsOf(visible, "week", "2025-12-29"));
  });

  // 300 households take about 1 s alone and over 5 s, the default limit, on a loaded machine.
  it("matches the full history for any household, period and first loaded month", {
    timeout: 60_000,
  }, () => {
    holds(
      fc.record({
        household: snapshotArb,
        kind: fc.constantFrom("day", "week", "month", "year"),
        date: dateArb,
        back: fc.integer({ min: 6, max: 20 }),
        whole: fc.boolean(),
      }),
      ({ household: { snapshot, today }, kind, date, back, whole }) => {
        const from = `${addMonths(monthOf(today), -back)}-01`;
        const loaded = windowed(snapshot, from);
        const { start, end } = clampPeriod(periodOf(kind, date), periodLimits(loaded, today));
        expect(cashFlowViews(loaded, start, end, today, { whole })).toEqual(
          cashFlowViews(snapshot, start, end, today, { whole }),
        );
        const month = monthOf(start);
        expect(categoryAverages(loaded, month, today)).toEqual(
          categoryAverages(snapshot, month, today),
        );
      },
      300,
    );
  });
});

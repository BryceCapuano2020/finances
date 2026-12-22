import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { calendarMonth } from "../budget/calendar.ts";
import { countedSpending, spentCents } from "../budget/spend.ts";
import { addDays, monthEnd } from "../dates.ts";
import type { RecurringStream, Snapshot } from "../domain.ts";
import { type Generated, holds, snapshotArb } from "../testkit/snapshot.ts";
import { landedHeadline } from "./cash-flow.ts";
import { planView } from "./plan.ts";
import { shownCents, sumCents } from "./rounding.ts";

const IDS = ["food", "fun", "rent", "gifts", "travel", "health"];

const setupArb = fc.record({
  off: fc.subarray(IDS, { maxLength: 2 }),
  disabled: fc.subarray(IDS, { maxLength: 2 }),
  fixed: fc.subarray(IDS, { maxLength: 3 }),
  billed: fc.subarray(IDS, { maxLength: 2 }),
});

type Setup = typeof setupArb extends fc.Arbitrary<infer S> ? S : never;

const billOf = (categoryId: string, month: string): RecurringStream => ({
  id: `r-${categoryId}`,
  merchant: "Shop",
  cadence: "monthly",
  amountCents: -5000,
  accountId: "a0",
  categoryId,
  lastDate: addDays(`${month}-01`, -20),
  nextDate: `${month}-20`,
});

const arrange = ({ snapshot, month }: Generated, setup: Setup): Snapshot => ({
  ...snapshot,
  categories: snapshot.categories.map((c) => ({
    ...c,
    disabled: setup.disabled.includes(c.id),
    variability: setup.fixed.includes(c.id) ? "fixed" : c.variability,
  })),
  recurring: setup.billed.map((id) => billOf(id, month)),
  budgetSettings: { savingsTargetCents: 0, offCategoryIds: setup.off, sinkingFunds: [] },
});

const rowFor = (snapshot: Snapshot, categoryId: string | null): string => {
  const category = snapshot.categories.find((c) => c.id === categoryId);
  if (!category) return "uncategorized";
  if (snapshot.budgetSettings?.offCategoryIds.includes(category.id)) return "turned_off";
  return category.disabled && category.variability !== "fixed" ? "hidden" : category.id;
};

const nonZero = (totals: Map<string, number>) => [...totals].filter(([, c]) => c !== 0).sort();

describe("Budget accounts for every charge", () => {
  it("puts each counted charge in exactly one row, in both compare modes", () => {
    holds(
      fc.tuple(snapshotArb, setupArb),
      ([g, setup]) => {
        const snapshot = arrange(g, setup);
        const expected = new Map<string, number>();
        for (const t of countedSpending(snapshot, g.month, true)) {
          const row = rowFor(snapshot, t.categoryId);
          expected.set(row, (expected.get(row) ?? 0) - t.amountCents);
        }
        for (const averages of [true, false]) {
          const view = planView(snapshot, g.month, { whole: false, averages, today: g.today });
          const rows = view.sections.flatMap((s) => s.rows);
          expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
          expect(nonZero(new Map(rows.map((r) => [r.id, r.spentCents])))).toEqual(
            nonZero(expected),
          );
          expect(view.top.spentCents).toBe(sumCents(rows.map((r) => r.spentCents)));
        }
      },
      200,
    );
  });

  it("shows the month's Spent the same on Budget, Cash flow and the calendar", () => {
    holds(
      fc.tuple(snapshotArb, setupArb),
      ([g, setup]) => {
        const snapshot = arrange(g, setup);
        const { month, today } = g;
        const exact = spentCents(countedSpending(snapshot, month, true));
        const days = calendarMonth(snapshot, month, today);
        expect(sumCents(days.map((d) => d.spentCents))).toBe(exact);
        const flow = landedHeadline(snapshot, `${month}-01`, monthEnd(month), today);
        for (const averages of [true, false]) {
          const budget = planView(snapshot, month, { averages, today }).top.spentCents;
          expect(budget).toBe(shownCents(exact));
          expect(budget).toBe(flow.spentCents);
        }
      },
      200,
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { monthEnd } from "../dates.ts";
import type { Snapshot } from "../domain.ts";
import { yearStrip } from "../period/strip.ts";
import { CATEGORIES, holds, snapshotArb } from "../testkit/snapshot.ts";
import { calendarView } from "../views/spending.ts";
import { categoryMonthly, categoryPace } from "./category-view.ts";
import { type BarSlice, type BreakdownSlice, breakdownView, heroFigures } from "./hero.ts";
import { countedSpending, spentCents } from "./spend.ts";

const known = new Set(CATEGORIES.map((c) => c.id));

const slicesOf = (slices: BreakdownSlice[]): BreakdownSlice[] =>
  slices.flatMap((s) => (s.inside ? s.inside : [s]));

const sliceFor = (slices: BreakdownSlice[], categoryId: string): number =>
  slicesOf(slices).find((s) => s.categoryId === categoryId)?.cents ?? 0;

const rowsFor = (snapshot: Snapshot, month: string, categoryId: string) =>
  countedSpending(snapshot, month, true).filter((t) =>
    categoryId === "" ? !known.has(t.categoryId ?? "") : t.categoryId === categoryId,
  );

const categoryArb = fc.constantFrom("food", "fun", "rent", "gifts", "travel", "health", "");

const withoutBars = ({ fill: _fill, rank: _rank, inside, ...slice }: BarSlice): BreakdownSlice => ({
  ...slice,
  ...(inside ? { inside: inside.map(withoutBars) } : {}),
});

describe("Breakdown", () => {
  it("slices sum to the month's spent total and match the hero", () => {
    holds(snapshotArb, ({ snapshot, month, today }) => {
      const view = breakdownView(snapshot, `${month}-01`, monthEnd(month), { whole: false });
      const sum = view.slices.reduce((total, s) => total + s.cents, 0);
      expect(sum).toBe(view.totalCents);
      for (const other of view.slices.filter((s) => s.inside))
        expect(other.cents).toBe((other.inside ?? []).reduce((t, s) => t + s.cents, 0));
      const hero = heroFigures(snapshot, month, today);
      expect(hero.spentCents).toBe(view.totalCents);
      expect(hero.breakdown).toEqual(view.slices.map(withoutBars));
    });
  });
});

describe("a category's spend", () => {
  it("equals the sum of its counted rows in every view", () => {
    holds(
      fc.tuple(snapshotArb, categoryArb),
      ([{ snapshot, month, today }, categoryId]) => {
        const rows = spentCents(rowsFor(snapshot, month, categoryId));
        const breakdown = breakdownView(snapshot, `${month}-01`, monthEnd(month), {
          whole: false,
        });
        expect(sliceFor(breakdown.slices, categoryId)).toBe(rows);
        if (categoryId === "") return;
        expect(categoryPace(snapshot, categoryId, month, today).spentCents).toBe(rows);
        expect(categoryMonthly(snapshot, categoryId, month).at(-1)?.cents).toBe(rows);
      },
      200,
    );
  });
});

describe("day totals", () => {
  it("add to the Breakdown total in the calendar when cents show", () => {
    holds(fc.tuple(snapshotArb, fc.constant(false)), ([{ snapshot, month, today }, whole]) => {
      const view = calendarView(snapshot, month, today, { whole });
      const days = view.days.filter((d) => d.inMonth).reduce((t, d) => t + d.spentCents, 0);
      expect(days).toBe(view.totalCents);
      expect(view.days.filter((d) => !d.inMonth).every((d) => d.spentCents === 0)).toBe(true);
    });
  });

  it("differ from the Breakdown total by at most half a dollar per counted transaction", () => {
    holds(snapshotArb, ({ snapshot, month, today }) => {
      const view = calendarView(snapshot, month, today);
      const days = view.days.filter((d) => d.inMonth).reduce((t, d) => t + d.spentCents, 0);
      const counted = countedSpending(snapshot, month, true).length;
      expect(Math.abs(days - view.totalCents)).toBeLessThanOrEqual(50 * counted);
    });
  });

  it("add to the month in the year view", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const year = yearStrip(snapshot, Number(month.slice(0, 4)), today);
        const days = year.filter((d) => d.date.startsWith(month));
        expect(days).toHaveLength(Number(monthEnd(month).slice(8)));
        const total = breakdownView(snapshot, `${month}-01`, monthEnd(month), { whole: false });
        expect(days.reduce((t, d) => t + d.spentCents, 0)).toBe(total.totalCents);
      },
      200,
    );
  });
});

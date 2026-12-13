import {
  type Category,
  type CategoryAverage,
  type FlexibleAverage,
  formatCents,
  formatDollars,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
  roundedToDollars,
  vsAverageCents,
} from "@finances/core";
import type { BudgetSection } from "./budget.ts";

export type PlanComparison = "avg" | "plan";

export interface PlanRow {
  id: string;
  name: string;
  group: string;
  spentCents: number;
  avgMonthCents: number;
  avgToDateCents: number;
  plannedCents: number;
  rolloverCents: number;
  capCents: number;
  hidden?: true;
}

export interface PlanTotals {
  spentCents: number;
  avgMonthCents: number;
  avgToDateCents: number;
  plannedCents: number;
  count: number;
}

export const planRows = (
  section: BudgetSection,
  averages: Map<string, CategoryAverage>,
): PlanRow[] =>
  section.rows.map((r) => ({
    id: r.category.id,
    name: r.category.name,
    group: r.category.group,
    spentCents: r.spentCents,
    avgMonthCents: averages.get(r.category.id)?.avgMonthCents ?? 0,
    avgToDateCents: averages.get(r.category.id)?.avgToDateCents ?? 0,
    plannedCents: r.plannedCents,
    rolloverCents: r.rolloverCents,
    capCents: r.plannedCents + r.rolloverCents,
  }));

export const vsAvgCents = (r: PlanRow): number => vsAverageCents(r.spentCents, r.avgToDateCents);

export const leftCents = (r: PlanRow): number => r.capCents - r.spentCents;

const sum = (rows: PlanRow[], pick: (r: PlanRow) => number): number =>
  rows.reduce((total, r) => total + pick(r), 0);

export const planTotals = (rows: PlanRow[], average?: FlexibleAverage): PlanTotals => {
  const planned = rows.filter((r) => r.capCents > 0);
  return {
    spentCents: average?.spentCents ?? sum(rows, (r) => r.spentCents),
    avgMonthCents: average?.monthCents ?? sum(rows, (r) => r.avgMonthCents),
    avgToDateCents: average?.toDateCents ?? sum(rows, (r) => r.avgToDateCents),
    plannedCents: sum(planned, (r) => r.capCents),
    count: rows.length,
  };
};

export const daysLeft = (month: IsoMonth, today: IsoDate): number => {
  const length = Number(monthEnd(month).slice(8, 10));
  if (month < monthOf(today)) return 0;
  if (month > monthOf(today)) return length;
  return length - Number(today.slice(8, 10));
};

export const overLabel = (overCents: number): string =>
  `${overCents < 100 ? formatCents(overCents) : formatDollars(overCents)} over`;

export const shownRows = (rows: PlanRow[], skip: (row: PlanRow) => boolean): PlanRow[] => {
  const counted = rows.filter((r) => !skip(r));
  const rounded = (pick: (r: PlanRow) => number) =>
    new Map(counted.map((r, i) => [r.id, roundedToDollars(counted.map(pick))[i] ?? 0]));
  const spent = rounded((r) => r.spentCents);
  const avg = rounded((r) => r.avgMonthCents);
  return rows.map((r) => ({
    ...r,
    spentCents: spent.get(r.id) ?? r.spentCents,
    avgMonthCents: avg.get(r.id) ?? r.avgMonthCents,
  }));
};

export const hiddenRow = (
  categories: Category[],
  averages: Map<string, CategoryAverage>,
  spending: Array<{ categoryId: string | null; amountCents: number }>,
  off: string[],
): PlanRow | null => {
  const ids = new Set(
    categories
      .filter(
        (c) =>
          c.disabled && c.kind === "expense" && c.variability === "flexible" && !off.includes(c.id),
      )
      .map((c) => c.id),
  );
  if (ids.size === 0) return null;
  const mine = [...ids].map((id) => averages.get(id));
  const total = (pick: (a: CategoryAverage) => number) =>
    mine.reduce((sum, a) => sum + (a ? pick(a) : 0), 0);
  return {
    id: "hidden",
    name: "Hidden",
    group: "",
    spentCents: spending
      .filter((t) => ids.has(t.categoryId ?? ""))
      .reduce((sum, t) => sum - t.amountCents, 0),
    avgMonthCents: total((a) => a.avgMonthCents),
    avgToDateCents: total((a) => a.avgToDateCents),
    plannedCents: 0,
    rolloverCents: 0,
    capCents: 0,
    hidden: true,
  };
};

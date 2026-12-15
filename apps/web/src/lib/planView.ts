import {
  type Category,
  type CategoryAverage,
  type FlexibleAverage,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
  UNCATEGORIZED,
  vsAverageCents,
} from "@finances/core";
import type { BudgetSection } from "./budget.ts";
import { exactCents, formatDollars, rowShown } from "./format.ts";
const rowsToShow = (v: number[]) => v.map(rowShown);
const rowsByKeyToShow = (m: Map<string, number>) =>
  new Map([...m].map(([k, v]) => [k, rowShown(v)]));

export type PlanComparison = "avg" | "plan";

export const UNCATEGORIZED_ROW = "uncategorized";

export interface PlanRow {
  id: string;
  name: string;
  group: string;
  spentCents: number;
  shownSpentCents?: number | undefined;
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
    shownSpentCents: r.shownSpentCents,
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
  const rounding = sum(rows, (r) => (r.shownSpentCents ?? r.spentCents) - r.spentCents);
  return {
    spentCents: average ? average.spentCents + rounding : sum(rows, (r) => r.spentCents),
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
  `${overCents < 100 ? exactCents(overCents) : formatDollars(overCents)} over`;

export const shownRows = (rows: PlanRow[], skip: (row: PlanRow) => boolean): PlanRow[] => {
  const counted = rows.filter((r) => !skip(r));
  const rounded = (pick: (r: PlanRow) => number) => {
    const dollars = rowsToShow(counted.map(pick));
    return new Map(counted.map((r, i) => [r.id, dollars[i] ?? 0]));
  };
  const spent = rounded((r) => r.spentCents);
  const avg = rounded((r) => r.avgMonthCents);
  const byToday = rounded((r) => r.avgToDateCents);
  return rows.map((r) => ({
    ...r,
    spentCents: r.shownSpentCents ?? spent.get(r.id) ?? r.spentCents,
    avgMonthCents: avg.get(r.id) ?? r.avgMonthCents,
    avgToDateCents: byToday.get(r.id) ?? r.avgToDateCents,
  }));
};

type SpendingRow = { categoryId: string | null; amountCents: number };

const isKnown = (categories: Category[], t: SpendingRow): boolean =>
  categories.some((c) => c.id === t.categoryId);

export const planSpending = <T extends SpendingRow>(categories: Category[], rows: T[]): T[] =>
  rows.filter((t) => isKnown(categories, t) || t.amountCents < 0);

export const uncategorizedRow = (
  categories: Category[],
  averages: Map<string, CategoryAverage>,
  spending: SpendingRow[],
): PlanRow | null => {
  const mine = spending.filter((t) => !isKnown(categories, t));
  const spent = mine.reduce((sum, t) => sum - t.amountCents, 0);
  const average = averages.get(UNCATEGORIZED);
  if (spent === 0 && !average?.avgMonthCents) return null;
  const whole = rowsByKeyToShow(
    spending.reduce((map, t) => {
      const key = isKnown(categories, t) ? (t.categoryId ?? "") : "";
      return map.set(key, (map.get(key) ?? 0) - t.amountCents);
    }, new Map<string, number>()),
  );
  return {
    id: UNCATEGORIZED_ROW,
    name: "Uncategorized",
    group: "",
    spentCents: spent,
    shownSpentCents: whole.get("") ?? 0,
    avgMonthCents: average?.avgMonthCents ?? 0,
    avgToDateCents: average?.avgToDateCents ?? 0,
    plannedCents: 0,
    rolloverCents: 0,
    capCents: 0,
    hidden: true,
  };
};

export const hiddenRow = (
  categories: Category[],
  averages: Map<string, CategoryAverage>,
  spending: Array<{ categoryId: string | null; amountCents: number }>,
  off: string[],
  showUnused = true,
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
  const wholeSpent = rowsByKeyToShow(
    spending.reduce(
      (map, t) => map.set(t.categoryId ?? "", (map.get(t.categoryId ?? "") ?? 0) - t.amountCents),
      new Map<string, number>(),
    ),
  );
  const total = (pick: (a: CategoryAverage) => number) =>
    mine.reduce((sum, a) => sum + (a ? pick(a) : 0), 0);
  const row: PlanRow = {
    id: "hidden",
    name: "Hidden",
    group: "",
    spentCents: spending
      .filter((t) => ids.has(t.categoryId ?? ""))
      .reduce((sum, t) => sum - t.amountCents, 0),
    shownSpentCents: [...ids].reduce((sum, id) => sum + (wholeSpent.get(id) ?? 0), 0),
    avgMonthCents: total((a) => a.avgMonthCents),
    avgToDateCents: total((a) => a.avgToDateCents),
    plannedCents: 0,
    rolloverCents: 0,
    capCents: 0,
    hidden: true,
  };
  const idle = row.spentCents === 0 && row.shownSpentCents === 0 && row.avgMonthCents === 0;
  return idle && !showUnused ? null : row;
};

export const unusedYearly = (r: PlanRow): boolean => r.capCents === 0 && r.spentCents === 0;

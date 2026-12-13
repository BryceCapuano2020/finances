import {
  type CategoryAverage,
  type FlexibleAverage,
  formatCents,
  formatDollars,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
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

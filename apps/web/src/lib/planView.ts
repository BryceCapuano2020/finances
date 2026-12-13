import {
  type CategoryAverage,
  daysBetween,
  formatCents,
  formatDollars,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
} from "@finances/core";
import type { BudgetSection } from "./budget.ts";
import type { ChecklistRow } from "./fixedChecklist.ts";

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
  plannedSpentCents: number;
  plannedCount: number;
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

export const vsAvgCents = (r: PlanRow): number => r.spentCents - r.avgToDateCents;

export const leftCents = (r: PlanRow): number => r.capCents - r.spentCents;

const sum = (rows: PlanRow[], pick: (r: PlanRow) => number): number =>
  rows.reduce((total, r) => total + pick(r), 0);

export const planTotals = (rows: PlanRow[]): PlanTotals => {
  const planned = rows.filter((r) => r.capCents > 0);
  return {
    spentCents: sum(rows, (r) => r.spentCents),
    avgMonthCents: sum(rows, (r) => r.avgMonthCents),
    avgToDateCents: sum(rows, (r) => r.avgToDateCents),
    plannedCents: sum(planned, (r) => r.capCents),
    plannedSpentCents: sum(planned, (r) => r.spentCents),
    plannedCount: planned.length,
    count: rows.length,
  };
};

export const daysLeft = (month: IsoMonth, today: IsoDate): number => {
  const length = Number(monthEnd(month).slice(8, 10));
  if (month < monthOf(today)) return 0;
  if (month > monthOf(today)) return length;
  return length - Number(today.slice(8, 10));
};

export const billSums = (bills: ChecklistRow[]) => {
  const sum = (status: ChecklistRow["status"]) =>
    bills.filter((b) => b.status === status).reduce((total, b) => total + b.amountCents, 0);
  const paidCents = sum("paid");
  const leftCents = sum("due");
  return { paidCents, leftCents, totalCents: paidCents + leftCents };
};

export const dueCount = (bills: ChecklistRow[]): number =>
  bills.filter((b) => b.status === "due").length;

export const dueLabel = (date: IsoDate, today: IsoDate): string => {
  const days = daysBetween(today, date);
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  return `In ${days} ${days === 1 ? "day" : "days"}`;
};

export const overLabel = (overCents: number): string =>
  `${overCents < 100 ? formatCents(overCents) : formatDollars(overCents)} over`;

import { addMonths } from "../dates.ts";
import type { BudgetLine, IsoMonth } from "../domain.ts";
import { copyForward } from "./copy-forward.ts";

export const monthLines = (budget: BudgetLine[], month: IsoMonth): BudgetLine[] => {
  const own = budget.filter((l) => l.month === month);
  if (own.length) return own;
  const source = budget.reduce(
    (latest, l) => (l.month < month && l.month > latest ? l.month : latest),
    "",
  );
  return copyForward(budget, source, month);
};

export interface LineChange {
  categoryId: string;
  plannedCents: number | null;
}

export const editPlan = (
  budget: BudgetLine[],
  month: IsoMonth,
  changes: LineChange[],
): BudgetLine[] => {
  const next = new Map(monthLines(budget, month).map((l) => [l.categoryId, l]));
  const real = changes.filter((c) => c.plannedCents !== null || next.has(c.categoryId));
  if (!real.length) return budget;
  const lineOf = (categoryId: string, plannedCents: number): BudgetLine => ({
    month,
    categoryId,
    plannedCents,
    rolloverCents: next.get(categoryId)?.rolloverCents ?? 0,
  });
  for (const { categoryId, plannedCents } of real) {
    if (plannedCents === null) next.delete(categoryId);
    else next.set(categoryId, lineOf(categoryId, plannedCents));
  }
  const removed = real.find((c) => c.plannedCents === null);
  if (!next.size && removed && monthLines(budget, addMonths(month, -1)).length)
    next.set(removed.categoryId, lineOf(removed.categoryId, 0));
  return [...budget.filter((l) => l.month !== month), ...next.values()];
};

export const withPlanLines = (budget: BudgetLine[], lines: BudgetLine[]): BudgetLine[] =>
  lines.reduce((all, l) => editPlan(all, l.month, [l]), budget);

export const writtenDown = (
  budget: BudgetLine[],
  months: IsoMonth[],
  openMonth: IsoMonth,
): BudgetLine[] => {
  const stored = [...new Set(budget.map((l) => l.month))].sort();
  const down: BudgetLine[] = [];
  const follows = (month: IsoMonth) => {
    const source = stored.findLast((m) => m < month);
    if (!source || stored.includes(month)) return;
    if (
      months.includes(month) ||
      (month <= openMonth && months.some((m) => source <= m && m < month))
    )
      down.push(...monthLines(budget, month));
  };
  const last = [openMonth, ...months].sort().at(-1) as IsoMonth;
  for (let m = stored[0] ?? last; m <= last; m = addMonths(m, 1)) follows(m);
  return down;
};

export const changePlanLines = (
  budget: BudgetLine[],
  lines: BudgetLine[],
  openMonth: IsoMonth,
): BudgetLine[] => {
  const months = lines.map((l) => l.month);
  const kept = [...budget, ...writtenDown(budget, months, openMonth)];
  const next = withPlanLines(kept, lines);
  return next === kept ? budget : next;
};

export const changePlan = (
  budget: BudgetLine[],
  month: IsoMonth,
  changes: LineChange[],
  openMonth: IsoMonth,
): BudgetLine[] => {
  const kept = [...budget, ...writtenDown(budget, [month], openMonth)];
  const next = editPlan(kept, month, changes);
  return next === kept ? budget : next;
};

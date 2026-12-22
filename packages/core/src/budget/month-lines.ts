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

const planKey = (lines: BudgetLine[]): string =>
  lines
    .map((l) => `${l.categoryId}:${l.plannedCents}`)
    .sort()
    .join();

export const keptPlan = (
  before: BudgetLine[],
  after: BudgetLine[],
  edited: IsoMonth[],
  openMonth: IsoMonth,
): BudgetLine[] => {
  const skip = new Set(edited);
  const kept: BudgetLine[] = [];
  let working = after;
  const first = before.reduce((m, l) => (l.month < m ? l.month : m), openMonth);
  for (let m = first; m <= openMonth; m = addMonths(m, 1)) {
    const shown = monthLines(before, m);
    if (skip.has(m) || !shown.length || planKey(shown) === planKey(monthLines(working, m)))
      continue;
    working = [...working.filter((l) => l.month !== m), ...shown];
    kept.push(...shown);
  }
  return kept;
};

const keeping = (
  before: BudgetLine[],
  after: BudgetLine[],
  edited: IsoMonth[],
  openMonth: IsoMonth,
): BudgetLine[] => {
  if (after === before) return before;
  const kept = keptPlan(before, after, edited, openMonth);
  const months = new Set(kept.map((l) => l.month));
  return [...after.filter((l) => !months.has(l.month)), ...kept];
};

export const changePlan = (
  budget: BudgetLine[],
  month: IsoMonth,
  changes: LineChange[],
  openMonth: IsoMonth,
): BudgetLine[] => keeping(budget, editPlan(budget, month, changes), [month], openMonth);

export const changePlanLines = (
  budget: BudgetLine[],
  lines: BudgetLine[],
  openMonth: IsoMonth,
): BudgetLine[] =>
  keeping(
    budget,
    withPlanLines(budget, lines),
    lines.map((l) => l.month),
    openMonth,
  );

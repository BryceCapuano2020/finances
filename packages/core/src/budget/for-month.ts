import { addMonths, monthOf } from "../dates.ts";
import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";
import { monthLines } from "./month-lines.ts";
import { monthSpendByCategory } from "./older.ts";
import { firstLoadedMonth } from "./older-range.ts";

const plannedByCategory = (lines: BudgetLine[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const l of lines) totals.set(l.categoryId, (totals.get(l.categoryId) ?? 0) + l.plannedCents);
  return totals;
};

const earliestLines = (lines: BudgetLine[]): Map<string, BudgetLine> => {
  const earliest = new Map<string, BudgetLine>();
  for (const l of lines) {
    const current = earliest.get(l.categoryId);
    if (!current || l.month < current.month) earliest.set(l.categoryId, l);
  }
  return earliest;
};

export const budgetFor = (snapshot: Snapshot, month: IsoMonth): BudgetLine[] => {
  const rolling = new Set(snapshot.categories.filter((c) => c.rollover).map((c) => c.id));
  const first = earliestLines(snapshot.budget.filter((l) => l.plannedCents > 0));
  const plannedByMonth = new Map<IsoMonth, Map<string, number>>();
  const plannedIn = (categoryId: string, m: IsoMonth): number => {
    let byCategory = plannedByMonth.get(m);
    if (!byCategory) {
      byCategory = plannedByCategory(monthLines(snapshot.budget, m));
      plannedByMonth.set(m, byCategory);
    }
    return byCategory.get(categoryId) ?? 0;
  };
  const spentByMonth = new Map<IsoMonth, Map<string, number>>();
  const spentIn = (categoryId: string, m: IsoMonth): number => {
    let byCategory = spentByMonth.get(m);
    if (!byCategory) {
      byCategory = monthSpendByCategory(snapshot, m);
      spentByMonth.set(m, byCategory);
    }
    return byCategory.get(categoryId) ?? 0;
  };
  const firstCoveredMonth = firstLoadedMonth(snapshot) ?? "";

  const rolloverInto = (categoryId: string): number => {
    const opening = first.get(categoryId);
    if (!opening || month < opening.month) return 0;
    let carried = opening.rolloverCents;
    const start = opening.month > firstCoveredMonth ? opening.month : firstCoveredMonth;
    const openMonth = monthOf(snapshot.asOf);
    // An opening balance typed by the owner is kept as typed until the first month rolls into it.
    // Debt is capped at one month's plan (the latest plan, for months with none). Credit is not.
    let cap = Math.max(opening.plannedCents, 0);
    for (let m = start; m < month && m < openMonth; m = addMonths(m, 1)) {
      const plan = plannedIn(categoryId, m);
      if (plan > 0) cap = plan;
      carried = Math.max(carried + plan - spentIn(categoryId, m), -cap);
    }
    return carried;
  };

  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  return monthLines(snapshot.budget, month)
    .filter((l) => !off.has(l.categoryId))
    .map((l) => ({
      ...l,
      rolloverCents: rolling.has(l.categoryId) ? rolloverInto(l.categoryId) : 0,
    }));
};

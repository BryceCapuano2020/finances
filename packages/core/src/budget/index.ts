import { addMonths, monthOf } from "../dates.ts";
import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";

const key = (categoryId: string, month: IsoMonth): string => `${categoryId}:${month}`;

const sumBy = (entries: Array<[string, number]>): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const [k, cents] of entries) totals.set(k, (totals.get(k) ?? 0) + cents);
  return totals;
};

const rolloverInto = (
  categoryId: string,
  month: IsoMonth,
  firstMonth: IsoMonth,
  planned: Map<string, number>,
  actual: Map<string, number>,
): number => {
  let carried = 0;
  for (let m = firstMonth; m < month; m = addMonths(m, 1)) {
    carried += (planned.get(key(categoryId, m)) ?? 0) + (actual.get(key(categoryId, m)) ?? 0);
  }
  return carried;
};

export const budgetFor = (snapshot: Snapshot, month: IsoMonth): BudgetLine[] => {
  const firstMonth = snapshot.budget.map((l) => l.month).sort()[0];
  if (!firstMonth) return [];
  const rolling = new Set(snapshot.categories.filter((c) => c.rollover).map((c) => c.id));
  const planned = sumBy(snapshot.budget.map((l) => [key(l.categoryId, l.month), l.plannedCents]));
  const actual = sumBy(
    snapshot.transactions.flatMap(
      (t): Array<[string, number]> =>
        t.categoryId ? [[key(t.categoryId, monthOf(t.date)), t.amountCents]] : [],
    ),
  );
  return snapshot.budget
    .filter((l) => l.month === month)
    .map((l) => ({
      ...l,
      rolloverCents: rolling.has(l.categoryId)
        ? rolloverInto(l.categoryId, month, firstMonth, planned, actual)
        : 0,
    }));
};

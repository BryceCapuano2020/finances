import { addMonths, monthOf } from "../dates.ts";
import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";

const key = (categoryId: string, month: IsoMonth): string => `${categoryId}:${month}`;

const sumBy = (entries: Array<[string, number]>): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const [k, cents] of entries) totals.set(k, (totals.get(k) ?? 0) + cents);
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
  const first = earliestLines(snapshot.budget);
  const planned = sumBy(snapshot.budget.map((l) => [key(l.categoryId, l.month), l.plannedCents]));
  const actual = sumBy(
    snapshot.transactions.flatMap(
      (t): Array<[string, number]> =>
        t.categoryId ? [[key(t.categoryId, monthOf(t.date)), t.amountCents]] : [],
    ),
  );

  const rolloverInto = (categoryId: string): number => {
    const opening = first.get(categoryId);
    if (!opening || month < opening.month) return 0;
    let carried = opening.rolloverCents;
    for (let m = opening.month; m < month; m = addMonths(m, 1)) {
      carried += (planned.get(key(categoryId, m)) ?? 0) + (actual.get(key(categoryId, m)) ?? 0);
    }
    return carried;
  };

  return snapshot.budget
    .filter((l) => l.month === month)
    .map((l) => ({
      ...l,
      rolloverCents: rolling.has(l.categoryId) ? rolloverInto(l.categoryId) : 0,
    }));
};

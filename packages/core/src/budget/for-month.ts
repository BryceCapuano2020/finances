import { addMonths, monthOf } from "../dates.ts";
import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";
import { countedSpending } from "./spend.ts";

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
  const first = earliestLines(snapshot.budget.filter((l) => l.plannedCents > 0));
  const planned = sumBy(snapshot.budget.map((l) => [key(l.categoryId, l.month), l.plannedCents]));
  const spentByMonth = new Map<IsoMonth, Map<string, number>>();
  const spentIn = (categoryId: string, m: IsoMonth): number => {
    let byCategory = spentByMonth.get(m);
    if (!byCategory) {
      byCategory = new Map();
      for (const t of countedSpending(snapshot, m))
        byCategory.set(
          t.categoryId ?? "",
          (byCategory.get(t.categoryId ?? "") ?? 0) - t.amountCents,
        );
      spentByMonth.set(m, byCategory);
    }
    return byCategory.get(categoryId) ?? 0;
  };
  const firstCoveredMonth = snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? "";

  const planAtOrBefore = (categoryId: string, m: IsoMonth): number => {
    let latest: BudgetLine | undefined;
    for (const l of snapshot.budget)
      if (l.categoryId === categoryId && l.month <= m && (!latest || l.month > latest.month))
        latest = l;
    return latest?.plannedCents ?? 0;
  };
  const capDebt = (categoryId: string, m: IsoMonth, carried: number): number =>
    Math.max(carried, -planAtOrBefore(categoryId, m));

  const rolloverInto = (categoryId: string): number => {
    const opening = first.get(categoryId);
    if (!opening || month < opening.month) return 0;
    let carried = capDebt(categoryId, opening.month, opening.rolloverCents);
    const start = opening.month > firstCoveredMonth ? opening.month : firstCoveredMonth;
    const openMonth = monthOf(snapshot.asOf);
    for (let m = start; m < month && m < openMonth; m = addMonths(m, 1)) {
      carried += (planned.get(key(categoryId, m)) ?? 0) - spentIn(categoryId, m);
      carried = capDebt(categoryId, addMonths(m, 1), carried);
    }
    return carried;
  };

  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  return snapshot.budget
    .filter((l) => l.month === month && !off.has(l.categoryId))
    .map((l) => ({
      ...l,
      rolloverCents: rolling.has(l.categoryId) ? rolloverInto(l.categoryId) : 0,
    }));
};

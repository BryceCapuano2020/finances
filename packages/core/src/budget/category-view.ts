import { addMonths, isIsoMonth } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { categoryAverages } from "./averages.ts";
import { bySpend } from "./breakdown-split.ts";
import { vsAverageCents } from "./figures.ts";
import { budgetFor } from "./for-month.ts";
import { spendHistory } from "./history.ts";
import { monthLines } from "./month-lines.ts";
import { monthSpendByCategory } from "./older.ts";
import { countedSpending, spentCents } from "./spend.ts";

export const CATEGORY_MONTHS = 12;
const TOP_MERCHANTS = 5;
const NORMAL_MONTHS = 6;

export interface CategoryMonth {
  month: IsoMonth;
  cents: Cents;
  plannedCents: Cents;
}

export interface CategoryPace {
  spentCents: Cents;
  plannedCents: Cents;
  capCents: Cents;
  avgMonthCents: Cents;
  avgKnown: boolean;
  avgToDateCents: Cents;
  against: "plan" | "avg" | null;
  gapCents: Cents;
}

export interface MerchantSpend {
  id: string;
  name: string;
  cents: Cents;
}

const ofCategory = (snapshot: Snapshot, categoryId: string, month: IsoMonth) =>
  countedSpending(snapshot, month, true).filter((t) => t.categoryId === categoryId);

export const categoryBarsEnd = (current: IsoMonth, asked: string | null): IsoMonth =>
  asked && isIsoMonth(asked) && asked < addMonths(current, -CATEGORY_MONTHS) ? asked : current;

export const categoryMonthly = (
  snapshot: Snapshot,
  categoryId: string,
  month: IsoMonth,
  asked?: string | null,
): CategoryMonth[] => {
  const before = asked === addMonths(month, -CATEGORY_MONTHS) ? 1 : 0;
  const length = CATEGORY_MONTHS + before;
  return Array.from({ length }, (_, i) => {
    const m = addMonths(month, i + 1 - length);
    return {
      month: m,
      cents: monthSpendByCategory(snapshot, m, true).get(categoryId) ?? 0,
      plannedCents: monthLines(snapshot.budget, m)
        .filter((l) => l.categoryId === categoryId)
        .reduce((sum, l) => sum + l.plannedCents, 0),
    };
  });
};

export const categoryPace = (
  snapshot: Snapshot,
  categoryId: string,
  month: IsoMonth,
  today: IsoDate,
): CategoryPace => {
  const spent = spentCents(ofCategory(snapshot, categoryId, month));
  const line = budgetFor(snapshot, month).find((l) => l.categoryId === categoryId);
  const plannedCents = line?.plannedCents ?? 0;
  const capCents = plannedCents + (line?.rolloverCents ?? 0);
  const average = categoryAverages(snapshot, month, today).find((a) => a.categoryId === categoryId);
  const avgMonthCents = average?.avgMonthCents ?? 0;
  const avgToDateCents = average?.avgToDateCents ?? 0;
  const avgKnown = spendHistory(snapshot, month, NORMAL_MONTHS).months.length > 0;
  if (capCents > 0)
    return {
      spentCents: spent,
      plannedCents,
      capCents,
      avgMonthCents,
      avgKnown,
      avgToDateCents,
      against: "plan",
      gapCents: spent - capCents,
    };
  return {
    spentCents: spent,
    plannedCents,
    capCents,
    avgMonthCents,
    avgKnown,
    avgToDateCents,
    against: avgToDateCents > 0 ? "avg" : null,
    gapCents: avgToDateCents > 0 ? vsAverageCents(spent, avgToDateCents) : 0,
  };
};

const rank = (rows: Transaction[]): MerchantSpend[] => {
  const totals = new Map<string, { name: string; date: string; cents: Cents }>();
  for (const r of rows) {
    const id = sourceMerchantOf(r);
    const seen = totals.get(id);
    const newest = !seen || r.date > seen.date || (r.date === seen.date && r.merchant < seen.name);
    totals.set(id, {
      name: newest ? r.merchant : (seen?.name ?? r.merchant),
      date: newest ? r.date : (seen?.date ?? r.date),
      cents: (seen?.cents ?? 0) - r.amountCents,
    });
  }
  return [...totals]
    .map(([id, { name, cents }]) => ({ id, name, cents }))
    .filter((m) => m.cents > 0)
    .sort(bySpend)
    .slice(0, TOP_MERCHANTS);
};

export const categoryTopMerchants = (
  snapshot: Snapshot,
  categoryId: string,
  month: IsoMonth,
): { month: MerchantSpend[]; year: MerchantSpend[] } => ({
  month: rank(ofCategory(snapshot, categoryId, month)),
  year: rank(
    Array.from({ length: CATEGORY_MONTHS }, (_, i) =>
      ofCategory(snapshot, categoryId, addMonths(month, i + 1 - CATEGORY_MONTHS)),
    ).flat(),
  ),
});

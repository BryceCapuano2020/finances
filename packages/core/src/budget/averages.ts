import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { type CompareTo, comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { projectedCurve } from "./compare-pace.ts";
import { includedFlexible } from "./flexible.ts";
import { spendHistory } from "./history.ts";
import { categoryNormals } from "./normals.ts";
import { olderTotalsIn } from "./older-range.ts";
import {
  countedSpending,
  expenseTransactions,
  inMonth,
  isUncategorized,
  spentCents,
  UNCATEGORIZED,
} from "./spend.ts";
import { median } from "./stats.ts";

const NORMAL_MONTHS = 6;

export interface CategoryAverage {
  categoryId: string;
  avgMonthCents: number;
  avgToDateCents: number;
}

const dayOf = (date: IsoDate): number => Number(date.slice(8, 10));

const throughDay = (month: IsoMonth, today: IsoDate): number | null => {
  if (month < monthOf(today)) return dayOf(monthEnd(month));
  if (month > monthOf(today)) return null;
  return dayOf(today);
};

export const categoryAverages = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): CategoryAverage[] => {
  const day = throughDay(month, today);
  const expenses = expenseTransactions(snapshot);
  const { months, spentIn } = spendHistory(snapshot, month, NORMAL_MONTHS);
  const average = (categoryId: string, own: Transaction[], normalCents: number) => {
    const toDate =
      day === null
        ? 0
        : month < monthOf(today)
          ? normalCents
          : median(
              months.map((m) => spentCents(inMonth(own, m).filter((t) => dayOf(t.date) <= day))),
            );
    return { categoryId, avgMonthCents: normalCents, avgToDateCents: toDate };
  };
  const lost = expenses.filter((t) => isUncategorized(snapshot, t));
  const known = new Set(snapshot.categories.map((c) => c.id));
  const lostNormal = median(months.map((m) => spentIn(m, lost, (id) => !known.has(id))));
  return [
    ...categoryNormals(snapshot, month).map((n) =>
      average(
        n.categoryId,
        expenses.filter((t) => t.categoryId === n.categoryId),
        n.normalCents,
      ),
    ),
    average(UNCATEGORIZED, lost, lostNormal),
  ];
};

export const flexibleSpentCents = (snapshot: Snapshot, month: IsoMonth): number => {
  const flexible = includedFlexible(snapshot);
  const older = olderTotalsIn(flexible, `${month}-01`, monthEnd(month));
  return (
    older.reduce((sum, t) => sum + t.cents, 0) + spentCents(countedSpending(flexible, month, true))
  );
};

export const flexibleRest = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, number> =>
  new Map(
    categoryAverages(includedFlexible(snapshot), month, today)
      .map((a): [string, number] => [a.categoryId, a.avgMonthCents - a.avgToDateCents])
      .filter(([, rest]) => rest > 0),
  );

export const projectedFlexibleCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  to: CompareTo = "usual",
  historyFrom?: IsoDate,
): number | null => {
  if (month !== monthOf(today)) return null;
  if (to === "usual") {
    const average = flexibleAverage(snapshot, month, today).monthCents;
    const rest = [...flexibleRest(snapshot, month, today).values()].reduce((a, b) => a + b, 0);
    return average > 0 ? flexibleSpentCents(snapshot, month) + rest : null;
  }
  const cmp = comparePeriod(
    includedFlexible(snapshot),
    periodOf("month", today),
    today,
    to,
    historyFrom,
  );
  return cmp.referenceTotalCents > 0
    ? (projectedCurve(cmp.current, cmp.reference)?.at(-1) ?? null)
    : null;
};

export interface FlexibleAverage {
  monthCents: number;
  toDateCents: number;
  spentCents: number;
}

export const flexibleAverage = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  historyFrom?: IsoDate,
): FlexibleAverage => {
  const cmp = comparePeriod(
    includedFlexible(snapshot),
    periodOf("month", `${month}-01`),
    today,
    "usual",
    historyFrom,
  );
  return {
    monthCents: cmp.referenceTotalCents,
    toDateCents: cmp.referenceToDateCents,
    spentCents: flexibleSpentCents(snapshot, month),
  };
};

export const categoriesWithHistory = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Set<string> =>
  new Set(
    categoryAverages(snapshot, month, today)
      .filter((a) => a.avgMonthCents > 0)
      .map((a) => a.categoryId),
  );

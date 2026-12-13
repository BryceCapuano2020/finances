import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { withoutBills } from "./calendar.ts";
import { categoryNormals } from "./normals.ts";
import {
  completeMonthsBefore,
  countedSpending,
  expenseTransactions,
  inMonth,
  spentCents,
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
  const months = completeMonthsBefore(snapshot, month, NORMAL_MONTHS);
  return categoryNormals(snapshot, month).map((n) => {
    const own = expenses.filter((t) => t.categoryId === n.categoryId);
    const toDate =
      day === null
        ? 0
        : median(
            months.map((m) => spentCents(inMonth(own, m).filter((t) => dayOf(t.date) <= day))),
          );
    return { categoryId: n.categoryId, avgMonthCents: n.normalCents, avgToDateCents: toDate };
  });
};

export const flexibleSpentCents = (snapshot: Snapshot, month: IsoMonth): number =>
  spentCents(countedSpending(withoutBills(snapshot), month, true));

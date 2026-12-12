import { countedIn, expenseTransactions } from "../budget/spend.ts";
import { addDays, addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import type { Period } from "./period.ts";

const monthsOf = (period: Period): IsoMonth[] => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(period.start); m <= monthOf(period.end); m = addMonths(m, 1)) months.push(m);
  return months;
};

export const spendByDate = (snapshot: Snapshot, periods: Period[]): ((date: IsoDate) => Cents) => {
  const expenses = expenseTransactions(snapshot);
  const byDate = new Map<IsoDate, Cents>();
  for (const month of new Set(periods.flatMap(monthsOf))) {
    for (const t of countedIn(snapshot, expenses, month)) {
      byDate.set(t.date, (byDate.get(t.date) ?? 0) - t.amountCents);
    }
  }
  return (date) => byDate.get(date) ?? 0;
};

export const daysOf = (period: Period): IsoDate[] => {
  const days: IsoDate[] = [];
  for (let d = period.start; d <= period.end; d = addDays(d, 1)) days.push(d);
  return days;
};

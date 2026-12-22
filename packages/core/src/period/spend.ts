import { spendLookup } from "../budget/compare-pace.ts";
import { olderTotalsIn } from "../budget/older-range.ts";
import { addDays, addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import type { Period } from "./period.ts";

export const monthsOf = (period: Period): IsoMonth[] => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(period.start); m <= monthOf(period.end); m = addMonths(m, 1)) months.push(m);
  return months;
};

// A year is drawn by month, so an older month's total can stand on its first day. Shorter periods
// are drawn by day, and are always inside the loaded rows.
export const spendByDate = (snapshot: Snapshot, periods: Period[]): ((date: IsoDate) => Cents) => {
  const loaded = spendLookup(snapshot, periods.flatMap(monthsOf));
  const older = new Map<IsoDate, Cents>();
  for (const period of periods.filter((p) => p.kind === "year"))
    for (const t of olderTotalsIn(snapshot, period.start, period.end))
      older.set(`${t.month}-01`, (older.get(`${t.month}-01`) ?? 0) + t.cents);
  return older.size === 0 ? loaded : (date) => older.get(date) ?? loaded(date);
};

export const daysOf = (period: Period): IsoDate[] => {
  const days: IsoDate[] = [];
  for (let d = period.start; d <= period.end; d = addDays(d, 1)) days.push(d);
  return days;
};

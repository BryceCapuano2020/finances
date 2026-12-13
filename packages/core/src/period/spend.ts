import { spendLookup } from "../budget/compare-pace.ts";
import { addDays, addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import type { Period } from "./period.ts";

export const monthsOf = (period: Period): IsoMonth[] => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(period.start); m <= monthOf(period.end); m = addMonths(m, 1)) months.push(m);
  return months;
};

export const spendByDate = (snapshot: Snapshot, periods: Period[]): ((date: IsoDate) => Cents) =>
  spendLookup(snapshot, periods.flatMap(monthsOf));

export const daysOf = (period: Period): IsoDate[] => {
  const days: IsoDate[] = [];
  for (let d = period.start; d <= period.end; d = addDays(d, 1)) days.push(d);
  return days;
};

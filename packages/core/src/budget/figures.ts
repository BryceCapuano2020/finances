import { addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { shownCents } from "../views/rounding.ts";
import { type CategoryAverage, categoryAverages, flexibleRest } from "./averages.ts";
import { dueBills, upcomingBillCents } from "./calendar.ts";
import { spentInRange } from "./spend.ts";

export interface RangeAverage {
  avgCents: number;
  toDateCents: number;
}

const dayOf = (date: IsoDate): number => Number(date.slice(8, 10));

export const restBeyondBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, number> => {
  const owed = new Map<string, number>();
  for (const bill of dueBills(snapshot, today, monthEnd(month)))
    owed.set(bill.categoryId, (owed.get(bill.categoryId) ?? 0) + bill.amountCents);
  return new Map(
    [...flexibleRest(snapshot, month, today)]
      .map(([id, rest]): [string, number] => [id, rest - (owed.get(id) ?? 0)])
      .filter(([, rest]) => rest > 0),
  );
};

const upcomingTotal = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBillCents(snapshot, month, today).values()].reduce((sum, cents) => sum + cents, 0);

export const projectedSpendCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): number | null => {
  if (month !== monthOf(today)) return null;
  const rest = [...restBeyondBills(snapshot, month, today).values()].reduce((a, b) => a + b, 0);
  return (
    spentInRange(snapshot, `${month}-01`, monthEnd(month)) +
    upcomingTotal(snapshot, month, today) +
    rest
  );
};

type AveragesOf = (month: IsoMonth) => CategoryAverage[];

export const memoAverages = (snapshot: Snapshot, today: IsoDate): AveragesOf => {
  const cache = new Map<IsoMonth, CategoryAverage[]>();
  return (month) => {
    const known = cache.get(month);
    if (known) return known;
    const fresh = categoryAverages(snapshot, month, today);
    cache.set(month, fresh);
    return fresh;
  };
};

export const proratedAverages = (
  averagesOf: AveragesOf,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): Map<string, RangeAverage> => {
  const totals = new Map<string, RangeAverage>();
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) {
    const first = `${m}-01`;
    const last = monthEnd(m);
    const start = from > first ? from : first;
    const end = to < last ? to : last;
    const whole = start === first && end === last;
    const through = today < end ? today : end;
    const days = daysBetween(start, end) + 1;
    const elapsed = through >= start ? daysBetween(start, through) + 1 : 0;
    for (const a of averagesOf(m)) {
      const entry = totals.get(a.categoryId) ?? { avgCents: 0, toDateCents: 0 };
      entry.avgCents += whole
        ? a.avgMonthCents
        : Math.round((a.avgMonthCents * days) / dayOf(last));
      entry.toDateCents += whole
        ? today >= end
          ? a.avgMonthCents
          : a.avgToDateCents
        : Math.round((a.avgMonthCents * elapsed) / dayOf(last));
      totals.set(a.categoryId, entry);
    }
  }
  return totals;
};

export const rangeAverages = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): Map<string, RangeAverage> => proratedAverages(memoAverages(snapshot, today), from, to, today);

export const vsAverageCents = (spentCents: number, averageCents: number): number =>
  shownCents(spentCents - averageCents);

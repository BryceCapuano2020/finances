import { addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { categoryAverages } from "./averages.ts";
import { upcomingBillCents } from "./calendar.ts";
import { projectedCurve } from "./compare-pace.ts";
import { spentInRange } from "./spend.ts";

export interface RangeAverage {
  avgCents: number;
  toDateCents: number;
}

const dayOf = (date: IsoDate): number => Number(date.slice(8, 10));

const upcomingTotal = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBillCents(snapshot, month, today).values()].reduce((sum, cents) => sum + cents, 0);

export const projectedSpendCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  historyFrom?: IsoDate,
): number | null => {
  if (month !== monthOf(today)) return null;
  const spent = spentInRange(snapshot, `${month}-01`, monthEnd(month));
  const floor = spent + upcomingTotal(snapshot, month, today);
  const cmp = comparePeriod(snapshot, periodOf("month", today), today, "usual", historyFrom);
  const pace = cmp.referenceComplete ? projectedCurve(cmp.current, cmp.reference)?.at(-1) : null;
  return Math.max(floor, pace ?? 0);
};

export const rangeAverages = (
  snapshot: Snapshot,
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
    for (const a of categoryAverages(snapshot, m, today)) {
      const entry = totals.get(a.categoryId) ?? { avgCents: 0, toDateCents: 0 };
      entry.avgCents += whole
        ? a.avgMonthCents
        : Math.round((a.avgMonthCents * days) / dayOf(last));
      entry.toDateCents += whole
        ? a.avgToDateCents
        : Math.round((a.avgMonthCents * elapsed) / dayOf(last));
      totals.set(a.categoryId, entry);
    }
  }
  return totals;
};

const wholeDollars = (cents: number): number => Math.round(cents / 100) * 100;

export const vsAverageCents = (spentCents: number, averageCents: number): number =>
  wholeDollars(spentCents) - wholeDollars(averageCents);

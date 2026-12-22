import { addDays } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import { dueDates } from "./cadence.ts";
import { businessDayNear } from "./calendar.ts";
import { daysApart } from "./days.ts";
import type { Cadence, MonthDay } from "./types.ts";

export interface Fit {
  cadence: Cadence;
  next: IsoDate;
}

const MONTH_DAY_CHOICES: MonthDay[] = ["last", ...Array.from({ length: 31 }, (_, i) => i + 1)];

const LONGEST_CLOSURE_DAYS = 5;

export const offBy = (paid: IsoDate, due: IsoDate): number => {
  const apart = Math.abs(daysApart(paid, due));
  if (apart === 0 || apart > LONGEST_CLOSURE_DAYS) return apart;
  const shifted = paid === businessDayNear(due, -1) || paid === businessDayNear(due, 1);
  return shifted ? 0 : apart;
};

export const tolerance = (cadence: Cadence): number => {
  if (cadence.every === "month") return 4;
  return cadence.every === "week" && cadence.interval === 1 ? 2 : 3;
};

const isLong = (cadence: Cadence): boolean => cadence.every === "month" && cadence.interval >= 3;

/** Total days off when every payment takes its own due date, or null when they do not fit. */
const score = (dates: IsoDate[], cadence: Cadence, anchor: IsoDate) => {
  const first = dates[0] as IsoDate;
  const last = dates.at(-1) as IsoDate;
  const span = { cadence, anchor, endsOn: null };
  const dues = dueDates(span, addDays(first, -4), addDays(last, 400));
  let index = 0;
  let total = 0;
  let missed = 0;
  let previous = -1;
  for (const date of dates) {
    while (index < dues.length && daysApart(dues[index] as IsoDate, date) > tolerance(cadence)) {
      index++;
    }
    const due = dues[index];
    if (!due || offBy(date, due) > tolerance(cadence)) return null;
    if (previous >= 0) missed += index - previous - 1;
    previous = index++;
    total += offBy(date, due);
  }
  const next = dues[previous + 1];
  return next && missed <= (isLong(cadence) ? 0 : 1) ? { total, missed, next } : null;
};

export const shapes = (dates: IsoDate[]): { cadence: Cadence; anchor: IsoDate }[] => {
  const first = dates[0] as IsoDate;
  const weekly = ([1, 2, 4] as const).flatMap((interval) =>
    dates.slice(0, 3).map((anchor) => ({ cadence: { every: "week", interval } as const, anchor })),
  );
  const monthly = ([1, 2, 3, 6, 12] as const).flatMap((interval) =>
    MONTH_DAY_CHOICES.map((day) => ({
      cadence: { every: "month", interval, day } as const,
      anchor: first,
    })),
  );
  const seen = new Set(dates.map((d) => Number(d.slice(8))));
  const days = MONTH_DAY_CHOICES.filter((d) => d === "last" || d === 1 || d === 15 || seen.has(d));
  const halfMonthly = days.flatMap((a, i) =>
    days.slice(i + 1).map((b) => ({
      cadence: { every: "half-month", days: [a, b] } as Cadence,
      anchor: first,
    })),
  );
  return [...weekly, ...monthly, ...halfMonthly];
};

/**
 * The steady cadence closest to the sorted payment dates, if there is one. Of two that fit equally
 * well, money in takes the later next date and money out the earlier one, so no paycheck is
 * invented and no bill is hidden.
 */
export const fitCadence = (dates: IsoDate[], income: boolean): Fit | null => {
  let best: (Fit & { cost: number }) | null = null;
  for (const { cadence, anchor } of shapes(dates)) {
    if (dates.length < (isLong(cadence) ? 2 : 3)) continue;
    const found = score(dates, cadence, anchor);
    if (!found) continue;
    const cost = found.total + found.missed * 10;
    const preferred =
      best && cost === best.cost && (income ? found.next > best.next : found.next < best.next);
    if (!best || cost < best.cost || preferred) best = { cadence, next: found.next, cost };
  }
  return best && { cadence: best.cadence, next: best.next };
};

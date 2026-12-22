import { addDays, addMonths, monthOf } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import { median } from "./amounts.ts";
import { cycleDays, dueDates } from "./cadence.ts";
import { daysApart } from "./days.ts";
import { offBy, shapes, tolerance } from "./fit.ts";
import type { Cadence, MonthDay } from "./types.ts";

const RECENT_DATES = 8;
const MONTH_GAP = [25, 36] as const;
const MISSED_COST = 10;
const UNEXPLAINED_COST = 15;
const GRACE_DAYS = 3;
const LATE_IN_MONTH = 27;
const EXACT_WEEKDAY_WEIGHT = 0.2;

export interface Rhythm {
  cadence: Cadence;
  next: IsoDate;
  matched: number;
  dates: number;
}

const datesOf = (cadence: Cadence, anchor: IsoDate, from: IsoDate, to: IsoDate) =>
  dueDates({ cadence, anchor, endsOn: null }, from, to);

export const dueAfter = (cadence: Cadence, anchor: IsoDate, date: IsoDate): IsoDate => {
  const from = addDays(date, Math.floor(cycleDays(cadence) / 2));
  return datesOf(cadence, anchor, from, `${addMonths(monthOf(from), 14)}-28`)[0] ?? anchor;
};

export const missedSince = (
  cadence: Cadence,
  anchor: IsoDate,
  paid: IsoDate,
  today: IsoDate,
): number => {
  const from = addDays(paid, Math.floor(cycleDays(cadence) / 2));
  return datesOf(cadence, anchor, from, addDays(today, -GRACE_DAYS - 1)).length;
};

const NEAR_DAYS = 5;
const FARTHEST_MATCH_DAYS = 8;

const onFirst = (c: Cadence) => c.every === "month" && c.interval === 1 && c.day === 1;
const onLastDay = (c: Cadence) => c.every === "month" && c.interval === 1 && c.day === "last";

const worthTrying = (dates: IsoDate[], strays: number) => {
  const gap = median(dates.slice(1).map((d, i) => daysApart(dates[i] as IsoDate, d)));
  const days = dates.map((d) => Number(d.slice(8)));
  const dayIn = (day: MonthDay) => (day === "last" ? 31 : day);
  const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b));
  const enoughNear = (wanted: MonthDay[]) =>
    days.filter((d) => wanted.some((w) => apart(d, dayIn(w)) <= FARTHEST_MATCH_DAYS)).length >=
    days.length - strays;
  return ({ cadence }: { cadence: Cadence }) => {
    const cycle = cycleDays(cadence);
    if (gap < cycle * 0.5 || gap > cycle * 1.6) return false;
    if (cadence.every === "half-month") return enoughNear(cadence.days);
    if (cadence.every !== "month") return true;
    const near = days.some((d) => apart(d, dayIn(cadence.day)) <= NEAR_DAYS);
    return near && enoughNear([cadence.day]);
  };
};

const isLong = (cadence: Cadence) => cadence.every === "month" && cadence.interval >= 3;

const match = (dates: IsoDate[], cadence: Cadence, anchor: IsoDate, span: [IsoDate, IsoDate]) => {
  const first = dates[0] as IsoDate;
  const dues = datesOf(cadence, anchor, ...span);
  const slack = tolerance(cadence);
  const hits: number[] = [];
  let off = 0;
  let index = 0;
  let last = first;
  for (const date of dates) {
    while (index < dues.length && daysApart(dues[index] as IsoDate, date) > slack) index++;
    const due = dues[index];
    if (!due || offBy(date, due) > slack) continue;
    hits.push(index++);
    const weekday = cadence.every === "week" ? EXACT_WEEKDAY_WEIGHT : 0;
    off += offBy(date, due) + Math.abs(daysApart(date, due)) * weekday;
    last = due;
  }
  const missed = hits.length ? (hits.at(-1) ?? 0) - (hits[0] ?? 0) + 1 - hits.length : 0;
  return { matched: hits.length, missed, off, last };
};

export const rhythmOf = (dates: IsoDate[], income: boolean): Rhythm | null => {
  const recent = [...new Set(dates)].sort().slice(-RECENT_DATES);
  const count = recent.length;
  if (count < 2) return null;
  const strays = Math.floor((count + 1) / 5);
  const span: [IsoDate, IsoDate] = [
    addDays(recent[0] as IsoDate, -4),
    addDays(recent.at(-1) as IsoDate, 4),
  ];
  let best: (Rhythm & { cost: number }) | null = null;
  let monthEndFit: (Rhythm & { cost: number }) | null = null;
  for (const { cadence, anchor } of shapes(recent).filter(worthTrying(recent, strays))) {
    const least = isLong(cadence) ? 2 : 3;
    if (count < least) continue;
    const { matched, missed, off, last } = match(recent, cadence, anchor, span);
    const extras = count - matched;
    if (matched < least || extras > strays || missed > (isLong(cadence) ? 0 : strays + 1)) continue;
    if (cadence.every === "half-month" && !income && (extras || missed)) continue;
    const cost = off + extras * UNEXPLAINED_COST + missed * MISSED_COST;
    const next = dueAfter(cadence, anchor, last);
    const tie = best && cost === best.cost && (income ? next > best.next : next < best.next);
    const fitted = { cadence, next, matched, dates: count, cost };
    if (!best || cost < best.cost || tie) best = fitted;
    if (onLastDay(cadence) && (!monthEndFit || cost < monthEndFit.cost)) monthEndFit = fitted;
  }
  if (!best) return null;
  const late = recent.filter((d) => Number(d.slice(8)) >= LATE_IN_MONTH).length * 2 >= count;
  const straddles = !income && late && onFirst(best.cadence) && monthEndFit;
  const close = straddles && straddles.cost <= best.cost + MISSED_COST / 2;
  const { cost: _, ...rhythm } = close && straddles ? straddles : best;
  return rhythm;
};

export const aMonthApart = (first: IsoDate, second: IsoDate): boolean => {
  const gap = daysApart(first, second);
  return gap >= MONTH_GAP[0] && gap <= MONTH_GAP[1];
};

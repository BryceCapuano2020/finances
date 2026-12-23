import { addDays, daysBetween, monthLength } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import type { Cadence, MonthDay, ScheduleEntry } from "./types.ts";

const MONTH_DAYS = 30.44;
const LONG_WINDOW = 20;
const LONGEST_CYCLE = 400;

const monthIndex = (date: IsoDate) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

const weeklyDates = (anchor: IsoDate, step: number, from: IsoDate, to: IsoDate): IsoDate[] => {
  const dates: IsoDate[] = [];
  const first = Math.ceil(daysBetween(anchor, from) / step);
  for (let date = addDays(anchor, first * step); date <= to; date = addDays(date, step)) {
    dates.push(date);
  }
  return dates;
};

const twoDigits = (n: number) => (n < 10 ? `0${n}` : `${n}`);

const monthlyDates = (
  anchor: IsoDate,
  interval: number,
  days: MonthDay[],
  from: IsoDate,
  to: IsoDate,
): IsoDate[] => {
  const dates: IsoDate[] = [];
  const offset = monthIndex(anchor);
  const last = monthIndex(to);
  for (let index = monthIndex(from); index <= last; index++) {
    if ((index - offset) % interval !== 0) continue;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const end = monthLength(year, month);
    const prefix = `${year}-${twoDigits(month)}-`;
    const inMonth = days.map((day) => (day === "last" ? end : Math.min(day, end)));
    for (const day of inMonth.sort((a, b) => a - b)) {
      const date = prefix + twoDigits(day);
      if (date >= from && date <= to && dates.at(-1) !== date) dates.push(date);
    }
  }
  return dates;
};

/** The cadence's dates in the range, on both sides of the anchor, up to the entry's end. */
export const dueDates = (
  entry: Pick<ScheduleEntry, "cadence" | "anchor" | "endsOn">,
  from: IsoDate,
  to: IsoDate,
): IsoDate[] => {
  const { cadence, anchor, endsOn } = entry;
  if (cadence.every === "unknown") return [];
  const end = endsOn !== null && endsOn < to ? endsOn : to;
  if (cadence.every === "week") return weeklyDates(anchor, 7 * cadence.interval, from, end);
  return cadence.every === "month"
    ? monthlyDates(anchor, cadence.interval, [cadence.day], from, end)
    : monthlyDates(anchor, 1, cadence.days, from, end);
};

export const countingFrom = (
  entry: Pick<ScheduleEntry, "cadence" | "anchor">,
  today: IsoDate,
): IsoDate => {
  const { anchor, cadence } = entry;
  const open = { ...entry, endsOn: null };
  const past = dueDates(open, anchor, addDays(today, -1));
  const last = past.at(-1);
  if (past.length < 2 || last === undefined) return anchor;
  const after = addDays(last, 1);
  const sameRhythm =
    cadence.every === "half-month" ||
    (cadence.every === "month" &&
      (cadence.interval === 1 || after.slice(0, 7) === last.slice(0, 7)));
  return sameRhythm ? after : (dueDates(open, today, addDays(today, LONGEST_CYCLE))[0] as IsoDate);
};

export const cycleDays = (cadence: Cadence): number => {
  if (cadence.every === "unknown") return 12 * MONTH_DAYS;
  if (cadence.every === "week") return 7 * cadence.interval;
  return cadence.every === "month" ? MONTH_DAYS * cadence.interval : MONTH_DAYS / 2;
};

const NEXT_DATE_GRACE = 7;

/** A payment this close to a due date is meant for it, even with an older one unpaid. */
export const graceDays = (cadence: Cadence): number => {
  const cycle = cycleDays(cadence);
  return cycle < 2 * NEXT_DATE_GRACE ? Math.floor(cycle / 2) : NEXT_DATE_GRACE;
};

/** The latest a bill can be paid and still be taken first: under one full cycle. */
export const lateDays = (cadence: Cadence): number => Math.ceil(cycleDays(cadence)) - 1;

/** How far from a due date a payment may land and still settle it. */
export const windowDays = (cadence: Cadence): number =>
  cadence.every === "month" ? LONG_WINDOW : Math.floor(cycleDays(cadence) / 2);

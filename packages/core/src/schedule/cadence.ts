import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth } from "../domain.ts";
import type { Cadence, MonthDay, ScheduleEntry } from "./types.ts";

const MONTH_DAYS = 30.44;
const LONG_WINDOW = 20;

/** ISO days sort as plain text, much faster than by locale. */
export const byDay = (a: IsoDate, b: IsoDate) => (a < b ? -1 : a > b ? 1 : 0);

const dayIn = (month: IsoMonth, day: MonthDay): IsoDate => {
  const last = Number(monthEnd(month).slice(8));
  const at = day === "last" ? last : Math.min(day, last);
  return `${month}-${String(at).padStart(2, "0")}`;
};

const monthIndex = (date: IsoDate) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

const weeklyDates = (anchor: IsoDate, step: number, from: IsoDate, to: IsoDate): IsoDate[] => {
  const dates: IsoDate[] = [];
  const first = Math.ceil(daysBetween(anchor, from) / step);
  for (let date = addDays(anchor, first * step); date <= to; date = addDays(date, step)) {
    dates.push(date);
  }
  return dates;
};

const monthlyDates = (
  anchor: IsoDate,
  interval: number,
  days: MonthDay[],
  from: IsoDate,
  to: IsoDate,
): IsoDate[] => {
  const dates: IsoDate[] = [];
  for (let month = monthOf(from); month <= monthOf(to); month = addMonths(month, 1)) {
    if ((monthIndex(month) - monthIndex(anchor)) % interval !== 0) continue;
    for (const date of days.map((day) => dayIn(month, day)).sort()) {
      if (date >= from && date <= to && !dates.includes(date)) dates.push(date);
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
  const end = endsOn !== null && endsOn < to ? endsOn : to;
  if (cadence.every === "week") return weeklyDates(anchor, 7 * cadence.interval, from, end);
  return cadence.every === "month"
    ? monthlyDates(anchor, cadence.interval, [cadence.day], from, end)
    : monthlyDates(anchor, 1, cadence.days, from, end);
};

export const cycleDays = (cadence: Cadence): number => {
  if (cadence.every === "week") return 7 * cadence.interval;
  return cadence.every === "month" ? MONTH_DAYS * cadence.interval : MONTH_DAYS / 2;
};

/** How far from a due date a payment may land and still settle it. */
export const windowDays = (cadence: Cadence): number =>
  cadence.every === "month" ? LONG_WINDOW : Math.floor(cycleDays(cadence) / 2);

import {
  addDays,
  addMonths,
  type Category,
  daysBetween,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
  type RecurringStream,
} from "@finances/core";
import { weekday } from "./dates.ts";

export interface Upcoming {
  stream: RecurringStream;
  date: IsoDate;
  days: number;
  income: boolean;
}

export interface CalendarCell {
  date: IsoDate;
  inMonth: boolean;
  items: RecurringStream[];
}

const addMonthsOn = (date: IsoDate, count: number): IsoDate => {
  const month = addMonths(monthOf(date), count);
  const day = Math.min(Number(date.slice(8)), Number(monthEnd(month).slice(8)));
  return `${month}-${String(day).padStart(2, "0")}`;
};

const semimonthly = (anchor: IsoDate, to: IsoDate): IsoDate[] => {
  const day = Number(anchor.slice(8));
  const slots = day > 15 ? [day - 15, day] : [day, day + 15];
  const dates: IsoDate[] = [];
  for (let m = monthOf(anchor); `${m}-01` <= to; m = addMonths(m, 1)) {
    const last = Number(monthEnd(m).slice(8));
    for (const slot of slots) {
      const date = `${m}-${String(Math.min(slot, last)).padStart(2, "0")}`;
      if (date >= anchor && date <= to && !dates.includes(date)) dates.push(date);
    }
  }
  return dates;
};

const step = (stream: RecurringStream, anchor: IsoDate, k: number): IsoDate => {
  switch (stream.cadence) {
    case "weekly":
      return addDays(anchor, 7 * k);
    case "biweekly":
      return addDays(anchor, 14 * k);
    case "monthly":
      return addMonthsOn(anchor, k);
    case "quarterly":
      return addMonthsOn(anchor, 3 * k);
    case "annual":
      return addMonthsOn(anchor, 12 * k);
    default:
      return anchor;
  }
};

export const occurrences = (stream: RecurringStream, from: IsoDate, to: IsoDate): IsoDate[] => {
  if (!stream.nextDate) return [];
  if (stream.cadence === "semimonthly") {
    return semimonthly(stream.nextDate, to).filter((d) => d >= from);
  }
  const dates: IsoDate[] = [];
  for (let k = 0; k < 400; k++) {
    const date = step(stream, stream.nextDate, k);
    if (date > to) break;
    if (date >= from) dates.push(date);
  }
  return dates;
};

export const upcoming = (
  streams: RecurringStream[],
  today: IsoDate,
  windowDays: number,
  categories: Category[],
): Upcoming[] => {
  const incomeIds = new Set(categories.filter((c) => c.kind === "income").map((c) => c.id));
  return streams
    .flatMap((stream) =>
      occurrences(stream, today, addDays(today, windowDays)).map((date) => ({
        stream,
        date,
        days: daysBetween(today, date),
        income: stream.categoryId !== null && incomeIds.has(stream.categoryId),
      })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
};

export const dueTotal = (items: Upcoming[]): number =>
  items.filter((u) => !u.income).reduce((sum, u) => sum + Math.abs(u.stream.amountCents), 0);

export const monthGrid = (month: IsoMonth, streams: RecurringStream[]): CalendarCell[][] => {
  const first = `${month}-01`;
  const last = monthEnd(month);
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const byDate = new Map<IsoDate, RecurringStream[]>();
  for (const s of streams) {
    for (const d of occurrences(s, start, end)) byDate.set(d, [...(byDate.get(d) ?? []), s]);
  }
  const weeks: CalendarCell[][] = [];
  for (let date = start; date <= end; date = addDays(date, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(date, i);
        return { date: d, inMonth: d.startsWith(month), items: byDate.get(d) ?? [] };
      }),
    );
  }
  return weeks;
};

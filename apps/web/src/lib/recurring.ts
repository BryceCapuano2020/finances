import type { IsoDate, IsoMonth, RecurringStream } from "@finances/core";
import { addDays, addMonths, daysBetween, daysInMonth, weekday } from "./dates.ts";

export interface Upcoming {
  stream: RecurringStream;
  date: IsoDate;
  days: number;
}

export interface CalendarCell {
  date: IsoDate;
  inMonth: boolean;
  items: RecurringStream[];
}

const step = (stream: RecurringStream, anchor: IsoDate, k: number): IsoDate => {
  switch (stream.cadence) {
    case "weekly":
      return addDays(anchor, 7 * k);
    case "biweekly":
      return addDays(anchor, 14 * k);
    case "semimonthly":
      return addDays(anchor, 15 * k);
    case "monthly":
      return addMonths(anchor, k);
    case "quarterly":
      return addMonths(anchor, 3 * k);
    case "annual":
      return addMonths(anchor, 12 * k);
  }
};

export const occurrences = (stream: RecurringStream, from: IsoDate, to: IsoDate): IsoDate[] => {
  if (!stream.nextDate) return [];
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
): Upcoming[] =>
  streams
    .flatMap((stream) => {
      const date = occurrences(stream, today, addDays(today, windowDays))[0];
      return date ? [{ stream, date, days: daysBetween(today, date) }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));

export const dueTotal = (items: Upcoming[]): number =>
  items.reduce((sum, u) => sum + Math.abs(u.stream.amountCents), 0);

export const monthGrid = (month: IsoMonth, streams: RecurringStream[]): CalendarCell[][] => {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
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

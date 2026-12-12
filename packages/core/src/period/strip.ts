import { type Shade, shadeOf } from "../budget/calendar.ts";
import { addDays } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { periodOf } from "./period.ts";
import { daysOf, spendByDate } from "./spend.ts";

export interface StripDay {
  date: IsoDate;
  spentCents: Cents;
  shade: Shade;
  future: boolean;
}

const shadedDays = (
  snapshot: Snapshot,
  start: IsoDate,
  end: IsoDate,
  today: IsoDate,
): StripDay[] => {
  const range = { ...periodOf("day", start), end };
  const spend = spendByDate(snapshot, [range]);
  const days = daysOf(range);
  const sorted = days
    .map(spend)
    .filter((cents) => cents > 0)
    .sort((a, b) => a - b);
  return days.map((date) => ({
    date,
    spentCents: spend(date),
    shade: shadeOf(spend(date), sorted),
    future: date > today,
  }));
};

export const yearStrip = (snapshot: Snapshot, year: number, today: IsoDate): StripDay[] =>
  shadedDays(snapshot, `${year}-01-01`, `${year}-12-31`, today);

export const trailingDays = (snapshot: Snapshot, today: IsoDate, count: number): StripDay[] =>
  shadedDays(snapshot, addDays(today, -364), today, today).slice(-count);

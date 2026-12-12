import { addDays } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { periodOf } from "./period.ts";
import { daysOf, spendByDate } from "./spend.ts";

export type Shade = 0 | 1 | 2 | 3 | 4;
export interface StripDay {
  date: IsoDate;
  spentCents: Cents;
  shade: Shade;
  future: boolean;
}

const shadeOf = (cents: Cents, sorted: Cents[]): Shade => {
  if (cents <= 0 || sorted.length === 0) return 0;
  const cut = (share: number): Cents => sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
  if (cents <= cut(0.25)) return 1;
  if (cents <= cut(0.5)) return 2;
  if (cents <= cut(0.75)) return 3;
  return 4;
};

export const shadedDays = (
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

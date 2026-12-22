import { dayNumber } from "../dates.ts";
import type { IsoDate } from "../domain.ts";

const MOST_REMEMBERED = 20_000;
const remembered = new Map<IsoDate, number>();

export const daysApart = (from: IsoDate, to: IsoDate): number => dayOf(to) - dayOf(from);

export const dayOf = (date: IsoDate): number => {
  const known = remembered.get(date);
  if (known !== undefined) return known;
  if (remembered.size >= MOST_REMEMBERED) remembered.clear();
  const day = dayNumber(date);
  remembered.set(date, day);
  return day;
};

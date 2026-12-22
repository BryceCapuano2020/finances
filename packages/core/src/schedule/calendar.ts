import { addDays, monthEnd } from "../dates.ts";
import type { IsoDate } from "../domain.ts";

/** How far a pay or due date on a weekend or bank holiday may move. */
export const SHIFT_DAYS = 3;

const weekday = (date: IsoDate): number => new Date(`${date}T00:00:00Z`).getUTCDay();

const nthWeekday = (year: string, month: string, day: number, nth: number): IsoDate => {
  const first = `${year}-${month}-01`;
  return addDays(first, ((day - weekday(first) + 7) % 7) + 7 * (nth - 1));
};

const lastMonday = (year: string, month: string): IsoDate => {
  const end = monthEnd(`${year}-${month}`);
  return addDays(end, -((weekday(end) + 6) % 7));
};

const FIXED = ["01-01", "06-19", "07-04", "11-11", "12-25"];
const MONDAY = 1;
const THURSDAY = 4;

// Federal Reserve holidays. A fixed one on a Sunday is observed on the Monday after.
const isBankHoliday = (date: IsoDate): boolean => {
  const year = date.slice(0, 4);
  const day = date.slice(5);
  const observed = weekday(date) === MONDAY && FIXED.includes(addDays(date, -1).slice(5));
  return (
    FIXED.includes(day) ||
    observed ||
    [
      nthWeekday(year, "01", MONDAY, 3),
      nthWeekday(year, "02", MONDAY, 3),
      lastMonday(year, "05"),
      nthWeekday(year, "09", MONDAY, 1),
      nthWeekday(year, "10", MONDAY, 2),
      nthWeekday(year, "11", THURSDAY, 4),
    ].includes(date)
  );
};

const isBusinessDay = (date: IsoDate): boolean => weekday(date) % 6 !== 0 && !isBankHoliday(date);

const MOST_REMEMBERED = 20_000;
const remembered = { 1: new Map<IsoDate, IsoDate>(), [-1]: new Map<IsoDate, IsoDate>() };

export const businessDayNear = (date: IsoDate, step: 1 | -1): IsoDate => {
  const found = remembered[step];
  const known = found.get(date);
  if (known !== undefined) return known;
  let day = date;
  while (!isBusinessDay(day)) day = addDays(day, step);
  if (found.size >= MOST_REMEMBERED) found.clear();
  found.set(date, day);
  return day;
};

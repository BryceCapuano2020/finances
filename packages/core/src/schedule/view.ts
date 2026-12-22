import { daysBetween } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { editsFrom, posted } from "./edits.ts";
import { settle } from "./settle.ts";
import type { ScheduleEntry } from "./types.ts";

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

const FIRST_DAY = "1970-01-01";
const LAST_DAY = "2200-12-31";
const MOST_DAYS = 1830;

/** Every date in a range is walked, so its span is bounded. */
export const rangeProblem = ({ from, to }: DateRange): string | null => {
  if (from < FIRST_DAY || to > LAST_DAY)
    return `from and to must be from ${FIRST_DAY} to ${LAST_DAY}`;
  if (from > to) return "from cannot be after to";
  return daysBetween(from, to) > MOST_DAYS ? "from and to can be at most 5 years apart" : null;
};

/** What the schedule routes answer: the list, its due dates in the range and the offered edits. */
export const scheduleView = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  { from, to }: DateRange,
  today: IsoDate,
) => {
  const rows = posted(transactions, today);
  const first = rows[0]?.date ?? today;
  // Settling is range-independent, so one pass over both ranges serves the dues and the edits.
  const all = settle(entries, rows, from < first ? from : first, to > today ? to : today, today);
  const between = (a: IsoDate, b: IsoDate) => all.filter((d) => d.dueOn >= a && d.dueOn <= b);
  return {
    entries,
    dues: between(from, to),
    edits: editsFrom(entries, rows, between(first, today), today),
  };
};

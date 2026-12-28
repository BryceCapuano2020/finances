import { addDays, daysBetween } from "../dates.ts";
import type { Category, IsoDate, Transaction } from "../domain.ts";
import { editsFrom } from "./edits.ts";
import { scheduleRows } from "./rows.ts";
import { payingSettler, settler } from "./settle.ts";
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

const HISTORY_DAYS = 730;
const LEAD_DAYS = 400;

export const scheduleReadsFrom = (today: IsoDate, from = today): IsoDate => {
  const history = addDays(today, -HISTORY_DAYS);
  const lead = addDays(from, -LEAD_DAYS);
  return lead < history ? lead : history;
};

/** What the schedule routes answer: the list, its due dates in the range and the offered edits. */
export const scheduleView = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  { from, to }: DateRange,
  today: IsoDate,
  categories: Category[] = [],
  paired: ReadonlySet<string> = new Set(),
) => {
  const dues = payingSettler(entries, transactions, today);
  const learned = transactions.some((t) => t.pending)
    ? settler(entries, transactions, today)
    : dues;
  const waiting = new Set(transactions.filter((t) => t.pending).map((t) => t.id));
  const edits = editsFrom(entries, transactions, today, learned, categories, paired).filter(
    (edit) =>
      edit.reason !== "ended" ||
      !dues(edit.endsOn, today).some(
        (due) =>
          due.entryId === edit.entryId && due.payments.some((p) => waiting.has(p.transactionId)),
      ),
  );
  return {
    entries,
    dues: dues(from, to),
    edits,
    rows: scheduleRows(entries, transactions, edits, today, dues),
  };
};

export type ScheduleView = ReturnType<typeof scheduleView>;

/** A read reaching back past the screen's window adds to the due dates, never to rows or edits. */
export const scheduleRead = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  range: DateRange,
  today: IsoDate,
  categories: Category[],
  paired: ReadonlySet<string>,
): ScheduleView => {
  const since = scheduleReadsFrom(today);
  const screen = transactions.filter((t) => t.date >= since);
  return {
    ...scheduleView(entries, screen, range, today, categories, paired),
    dues: payingSettler(entries, transactions, today)(range.from, range.to),
  };
};

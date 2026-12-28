import { addDays } from "../dates.ts";
import type { Cents, IsoDate, Transaction } from "../domain.ts";
import { dueDates, owedFrom } from "./cadence.ts";
import { nextPaycheck, unpaid, unpaidCents } from "./figures.ts";
import { payingSettler } from "./settle.ts";
import type { Cadence, Due, ScheduleEntry } from "./types.ts";
import type { DateRange } from "./view.ts";

/** A yearly cadence always has a date this far back and this far ahead. */
const YEAR_AND_A_BIT = 400;
const OVERDUE_DAYS = 31;

const perYear = (cadence: Cadence): number => {
  if (cadence.every === "week") return 52 / cadence.interval;
  if (cadence.every === "unknown") return 0;
  return cadence.every === "month" ? 12 / cadence.interval : 24;
};

export const yearlyEntryCents = (
  entry: Pick<ScheduleEntry, "amountCents" | "cadence"> & { endsOn?: IsoDate | null },
  today?: IsoDate,
): Cents => {
  const over = today !== undefined && !!entry.endsOn && entry.endsOn <= today;
  return over ? 0 : entry.amountCents * perYear(entry.cadence);
};

export type DueStatus = Due["status"] | "unpaid";

export interface EntryStatus<S extends DueStatus = Due["status"]> {
  nextDue: IsoDate | null;
  status: S | null;
}

export type ReadDue = Omit<Due, "status"> & { status: DueStatus };

const asRead = (dues: Due[]): ReadDue[] =>
  dues
    .filter((d) => d.kind !== "paycheck" || !d.cleared)
    .map((d) => (d.cleared ? { ...d, status: "unpaid" as const } : d));

/** Every date in the range, a missed one kept as unpaid once a later date is paid, as Budget keeps it. */
export const duesAsRead = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
  { from, to }: DateRange,
): ReadDue[] => asRead(payingSettler(entries, transactions, today)(from, to, true));

/** The oldest late date, else the latest due date while it is unpaid, else the next one to pay. */
const pick = <D extends ReadDue>(dues: D[], today: IsoDate, range?: DateRange): D | undefined => {
  const late = dues.find((d) => d.status === "late");
  if (late) return late;
  if (range) {
    const owed = dues.find((d) => d.status !== "paid" && !d.cleared);
    return owed ?? dues.find((d) => d.status === "unpaid") ?? dues[0];
  }
  const latest = dues.filter((d) => d.dueOn <= today).at(-1);
  if (latest && latest.status !== "paid" && !latest.cleared) return latest;
  return dues.find((d) => d.dueOn > today && d.status !== "paid");
};

/** Where each entry stands. With a range, only entries with a date inside it are listed. */
export const entryStatuses = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
  range?: DateRange,
): Map<string, EntryStatus<DueStatus>> => {
  const settled = payingSettler(entries, transactions, today);
  const read = (from: IsoDate, to: IsoDate): ReadDue[] =>
    range ? asRead(settled(from, to, true)) : settled(from, to);
  return statusesFrom(entries, read, today, range);
};

export const statusesFrom = <D extends ReadDue>(
  entries: ScheduleEntry[],
  duesIn: (from: IsoDate, to: IsoDate) => D[],
  today: IsoDate,
  range?: DateRange,
): Map<string, EntryStatus<D["status"]>> => {
  const from = range?.from ?? addDays(today, -YEAR_AND_A_BIT);
  const to = range?.to ?? addDays(today, YEAR_AND_A_BIT);
  const dues = duesIn(from, to);
  const [back, ahead] = [addDays(today, -YEAR_AND_A_BIT), addDays(today, YEAR_AND_A_BIT)];
  const [wideFrom, wideTo] = [from < back ? from : back, to > ahead ? to : ahead];
  const wide = duesIn(wideFrom, wideTo);
  const paid = wide.filter((d) => d.status === "paid");
  const statuses = new Map<string, EntryStatus<D["status"]>>();
  for (const entry of entries) {
    const own = dues.filter((d) => d.entryId === entry.id);
    const due = pick(own, today, range);
    // Weak and dismissed entries are never settled: they only have dates.
    const settled = own.length > 0;
    const start = range ? from : today;
    const owed = owedFrom(entry);
    const first = start > owed ? start : owed;
    const last = range ? to : addDays(first, YEAR_AND_A_BIT);
    const dates = settled ? [] : dueDates(entry, first, last);
    if (range && !settled && dates.length === 0) continue;
    const paidThrough = paid.findLast((d) => d.entryId === entry.id)?.dueOn ?? "";
    const unpaidDate = dates.find((date) => date > paidThrough);
    const listed = entry.state === "dismissed" ? undefined : unpaidDate;
    statuses.set(entry.id, {
      nextDue: due?.status === "unpaid" ? null : (due?.dueOn ?? listed ?? null),
      status: due?.status ?? null,
    });
  }
  return statuses;
};

/** The bills still unpaid before the next paycheck, and their sum. */
export const beforeNextPaycheck = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
) => {
  const from = addDays(today, -OVERDUE_DAYS);
  const dues = payingSettler(entries, transactions, today)(from, addDays(today, YEAR_AND_A_BIT));
  const paycheck = nextPaycheck(dues, today);
  if (!paycheck) return { paycheck, unpaid: [], totalCents: 0 };
  const dayBefore = addDays(paycheck.dueOn, -1);
  // A paycheck that is late in posting still leaves today's bills to pay.
  const owed = unpaid(dues, from, dayBefore > today ? dayBefore : today);
  return { paycheck, unpaid: owed, totalCents: owed.reduce((sum, d) => sum + unpaidCents(d), 0) };
};

import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import {
  type Due,
  isCounted,
  payingSettler,
  type ScheduleEntry,
  SHIFT_DAYS,
  settlingRows,
} from "../schedule/index.ts";

export interface EntryDue extends Due {
  entry: ScheduleEntry;
}

export const scheduleOf = (snapshot: Snapshot): ScheduleEntry[] => snapshot.schedule ?? [];

export const countedEntries = (snapshot: Snapshot): ScheduleEntry[] =>
  scheduleOf(snapshot).filter(isCounted);

export const liveEntries = (snapshot: Snapshot, month: IsoMonth): ScheduleEntry[] =>
  countedEntries(snapshot).filter(
    (e) => e.cadence.every !== "unknown" && (e.endsOn === null || e.endsOn >= `${month}-01`),
  );

export const LONGEST_LATE_MONTHS = 12;

type Reader = (from: IsoDate, to: IsoDate, keepCleared?: boolean) => EntryDue[];

const readers = new WeakMap<Snapshot, Map<IsoDate, Reader>>();

const readerFor = (snapshot: Snapshot, today: IsoDate): Reader => {
  const days = readers.get(snapshot) ?? new Map<IsoDate, Reader>();
  readers.set(snapshot, days);
  const known = days.get(today);
  if (known) return known;
  const entries = new Map(scheduleOf(snapshot).map((e) => [e.id, e]));
  const settled = payingSettler([...entries.values()], settlingRows(snapshot), today);
  const reader: Reader = (from, to, keepCleared) =>
    settled(from, to, keepCleared).map((due) => ({
      ...due,
      entry: entries.get(due.entryId) as ScheduleEntry,
    }));
  days.set(today, reader);
  return reader;
};

export const duesIn = (snapshot: Snapshot, from: IsoDate, to: IsoDate, today: IsoDate) =>
  readerFor(snapshot, today)(from, to);

export const monthBills = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): EntryDue[] =>
  readerFor(snapshot, today)(`${month}-01`, monthEnd(month), true).filter(
    (d) => d.kind !== "paycheck",
  );

export const owedBills = (snapshot: Snapshot, today: IsoDate, to: IsoDate): EntryDue[] =>
  duesIn(snapshot, `${monthOf(today)}-01`, to, today).filter(
    (d) => d.kind !== "paycheck" && d.status !== "paid" && !d.cleared,
  );

export const owedPaychecks = (snapshot: Snapshot, today: IsoDate, to: IsoDate): EntryDue[] =>
  duesIn(snapshot, addDays(today, -SHIFT_DAYS), to, today).filter(
    (d) => d.kind === "paycheck" && d.status !== "paid",
  );

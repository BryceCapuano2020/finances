import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { postedCopies } from "../sync/pending-copies.ts";
import { IMPORTED_ID_PREFIX } from "../sync/types.ts";
import { dueDates, owedFrom } from "./cadence.ts";
import { type Candidate, candidates } from "./candidates.ts";
import { type DueCalendar, dueCalendar } from "./due-calendar.ts";
import { byPreference } from "./preference.ts";
import { settlement } from "./settled.ts";
import type { Due, ScheduleEntry } from "./types.ts";

const MARGIN_DAYS = 40;

export const isCounted = (entry: ScheduleEntry): boolean =>
  entry.state === "confirmed" || (entry.state === "suggested" && entry.strength === "strong");

const keyOf = (entryId: string, dueOn: IsoDate) => `${entryId}|${dueOn}`;

interface Slot {
  payments: Due["payments"];
  paidOn: IsoDate[];
  cents: number;
}

const accepts = (candidate: Candidate, slot: Slot) => {
  if (slot.payments.length === 0) return true;
  const { entry, due, payment, byCategory, offAmount, shared, turn } = candidate;
  if (turn === "in-order" && settlement(entry, due.dueOn, slot.payments, slot.paidOn).settles) {
    return false;
  }
  const expected = Math.abs(entry.amountCents);
  const open = Math.abs(slot.cents) < expected;
  const total = Math.abs(slot.cents + payment.cents);
  const anyTotal = entry.amountVaries || (offAmount && !shared);
  return !byCategory && open && (anyTotal || total * 4 <= expected * 5);
};

const assign = (
  entries: ScheduleEntry[],
  rows: Transaction[],
  today: IsoDate,
  calendar: DueCalendar,
) => {
  const used = new Set<string>();
  const settled = new Map<string, Slot>();
  for (const candidate of byPreference(candidates(entries, rows, today, calendar), entries)) {
    const { entry, due, payment } = candidate;
    const key = keyOf(entry.id, due.dueOn);
    const slot = settled.get(key) ?? { payments: [], paidOn: [], cents: 0 };
    if (payment.parts.some((t) => used.has(t.id)) || !accepts(candidate, slot)) continue;
    for (const t of payment.parts) {
      used.add(t.id);
      slot.payments.push({ transactionId: t.id, cents: t.amountCents });
      slot.paidOn.push(t.date);
      slot.cents += t.amountCents;
    }
    settled.set(key, slot);
  }
  return settled;
};

const dueOf = (
  entry: ScheduleEntry,
  dueOn: IsoDate,
  payments: Due["payments"],
  today: IsoDate,
  paidOn: IsoDate[],
): Due => {
  const { paid, amount, earlier, settles } = settlement(entry, dueOn, payments, paidOn);
  const open = payments.length > 0 ? "part-paid" : today > dueOn ? "late" : "due";
  return {
    entryId: entry.id,
    kind: entry.kind,
    dueOn,
    // Once settled for less, what was charged is what was expected.
    expectedCents: settles && (earlier || paid < amount) ? paid : amount,
    paidCents: paid,
    status: settles ? "paid" : open,
    payments,
  };
};

const stillOwed = (dues: Due[], keepCleared: boolean): Due[] => {
  const paidThrough = dues.findLast((d) => d.status === "paid")?.dueOn ?? "";
  return dues.flatMap((d) => {
    const short = d.status === "part-paid" && d.kind !== "paycheck";
    if ((d.status !== "late" && !short) || d.dueOn > paidThrough) return [d];
    return keepCleared || short ? [{ ...d, cleared: true as const }] : [];
  });
};

const isHistory = (entry: ScheduleEntry, { payments, status }: Due) =>
  payments.length > 0 && (status === "paid" || owedFrom(entry) === entry.anchor);

const booked = (transactions: Transaction[], today: IsoDate) =>
  transactions
    .filter((t) => t.amountCents !== 0 && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

/**
 * An imported pending row may never post. A pending deposit is not income yet, so it pays no
 * paycheck either.
 */
const mayPay = (t: Transaction) =>
  !t.pending || (t.amountCents < 0 && !t.id.startsWith(IMPORTED_ID_PREFIX));

const settlerOver = (entries: ScheduleEntry[], rows: Transaction[], today: IsoDate) => {
  const counted = entries.filter(isCounted);
  // The whole history settles together, so the range asked for never changes an answer.
  const settled = assign(counted, rows, today, dueCalendar(rows, today));
  return (from: IsoDate, to: IsoDate, keepCleared = false): Due[] => {
    const first = rows[0]?.date ?? from;
    const start = addDays(first < from ? first : from, -MARGIN_DAYS);
    const end = addDays(today > to ? today : to, MARGIN_DAYS);
    return counted
      .flatMap((entry) =>
        stillOwed(
          dueDates(entry, start, end).map((dueOn) => {
            const slot = settled.get(keyOf(entry.id, dueOn));
            const payments = [...(slot?.payments ?? [])];
            return dueOf(entry, dueOn, payments, today, slot?.paidOn ?? []);
          }),
          keepCleared,
        )
          .filter((due) => due.dueOn >= from && due.dueOn <= to)
          .filter((due) => due.dueOn >= owedFrom(entry) || isHistory(entry, due)),
      )
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.entryId.localeCompare(b.entryId));
  };
};

/** Posted rows only, for what the schedule learns from. */
export const settler = (entries: ScheduleEntry[], transactions: Transaction[], today: IsoDate) =>
  settlerOver(
    entries,
    booked(transactions, today).filter((t) => !t.pending),
    today,
  );

/** A pending charge pays as a posted one does, and never beside its posted row. */
export const payingRows = (transactions: Transaction[], today: IsoDate) => {
  const rows = booked(transactions, today).filter(mayPay);
  const posted = postedCopies(rows);
  return rows.filter((t) => !posted.has(t));
};

export const payingSettler = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
) => settlerOver(entries, payingRows(transactions, today), today);

export const settlingRows = ({
  transactions,
  older,
}: Pick<Snapshot, "transactions" | "older">): Transaction[] =>
  older?.claimable ? [...older.claimable, ...transactions] : transactions;

export const settle = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): Due[] => settler(entries, transactions, today)(from, to);

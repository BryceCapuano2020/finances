import { addDays } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { dueDates } from "./cadence.ts";
import { type Candidate, candidates } from "./candidates.ts";
import { type DueCalendar, dueCalendar } from "./due-calendar.ts";
import { byPreference } from "./preference.ts";
import type { Due, ScheduleEntry } from "./types.ts";

const MARGIN_DAYS = 40;
const SAME_PRICE_PERCENT = 10;

const counts = (entry: ScheduleEntry): boolean =>
  entry.state === "confirmed" || (entry.state === "suggested" && entry.strength === "strong");

const keyOf = (entryId: string, dueOn: IsoDate) => `${entryId}|${dueOn}`;

const paidOf = (payments: Due["payments"]) => payments.reduce((sum, p) => sum + p.cents, 0);

interface Slot {
  payments: Due["payments"];
  cents: number;
}

const accepts = (candidate: Candidate, slot: Slot) => {
  if (slot.payments.length === 0) return true;
  const { entry, payment, byCategory, offAmount, shared } = candidate;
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
    const slot = settled.get(key) ?? { payments: [], cents: 0 };
    if (payment.parts.some((t) => used.has(t.id)) || !accepts(candidate, slot)) continue;
    for (const t of payment.parts) {
      used.add(t.id);
      slot.payments.push({ transactionId: t.id, cents: t.amountCents });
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
): Due => {
  const paid = Math.abs(paidOf(payments));
  const amount = Math.abs(entry.amountCents);
  const enough = entry.amountCents > 0 || entry.amountVaries || paid >= amount;
  const settles = payments.length > 0 && (enough || within(paid, amount, SETTLES_PERCENT));
  const open = payments.length > 0 ? "part-paid" : today > dueOn ? "late" : "due";
  return {
    entryId: entry.id,
    kind: entry.kind,
    dueOn,
    // Once settled for less, what was charged is what was expected.
    expectedCents: settles && paid < amount ? paid : amount,
    paidCents: paid,
    status: settles ? "paid" : open,
    payments,
  };
};

const stillOwed = (dues: Due[]): Due[] => {
  const paidThrough = dues.findLast((d) => d.status === "paid")?.dueOn ?? "";
  return dues.filter((d) => d.status !== "late" || d.dueOn > paidThrough);
};

const atAnOldPrice = (dues: Due[]): Due[] => {
  const paidThrough = dues.findLast((d) => d.status === "paid")?.dueOn ?? "";
  const repeated = (due: Due) =>
    dues.some((d) => d !== due && within(d.paidCents, due.paidCents, SAME_PRICE_PERCENT));
  return dues.map((due) =>
    due.status === "part-paid" && due.dueOn < paidThrough && repeated(due)
      ? { ...due, status: "paid", expectedCents: due.paidCents }
      : due,
  );
};

export const settler = (entries: ScheduleEntry[], transactions: Transaction[], today: IsoDate) => {
  const counted = entries.filter(counts);
  const rows = transactions
    .filter((t) => !t.pending && t.amountCents !== 0 && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  // The whole history settles together, so the range asked for never changes an answer.
  const settled = assign(counted, rows, today, dueCalendar(rows, today));
  return (from: IsoDate, to: IsoDate): Due[] => {
    const first = rows[0]?.date ?? from;
    const start = addDays(first < from ? first : from, -MARGIN_DAYS);
    const end = addDays(today > to ? today : to, MARGIN_DAYS);
    return counted
      .flatMap((entry) =>
        stillOwed(
          atAnOldPrice(
            dueDates(entry, start, end).map((dueOn) => {
              const payments = settled.get(keyOf(entry.id, dueOn))?.payments ?? [];
              return dueOf(entry, dueOn, [...payments], today);
            }),
          ),
        )
          .filter((due) => due.dueOn >= from && due.dueOn <= to)
          // Before the anchor only what was paid is history; nothing was owed.
          .filter((due) => due.dueOn >= entry.anchor || due.payments.length > 0),
      )
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.entryId.localeCompare(b.entryId));
  };
};

export const settle = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): Due[] => settler(entries, transactions, today)(from, to);

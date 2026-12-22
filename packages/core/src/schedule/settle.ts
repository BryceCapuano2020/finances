import { addDays } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { dueDates } from "./cadence.ts";
import { type Candidate, candidates } from "./candidates.ts";
import type { Due, ScheduleEntry } from "./types.ts";

const MARGIN_DAYS = 40;

const counts = (entry: ScheduleEntry): boolean =>
  entry.state === "confirmed" || (entry.state === "suggested" && entry.strength === "strong");

const keyOf = (entryId: string, dueOn: IsoDate) => `${entryId}|${dueOn}`;

const paidOf = (payments: Due["payments"]) => payments.reduce((sum, p) => sum + p.cents, 0);

const byPreference = (a: Candidate, b: Candidate): number =>
  Number(a.byCategory) - Number(b.byCategory) ||
  Number(a.offAmount) - Number(b.offAmount) ||
  a.rank - b.rank ||
  a.distance - b.distance ||
  a.dueOn.localeCompare(b.dueOn) ||
  a.payment.date.localeCompare(b.payment.date) ||
  a.entry.id.localeCompare(b.entry.id);

const accepts = (candidate: Candidate, payments: Due["payments"]) => {
  if (payments.length === 0) return true;
  const { entry, payment, byCategory, offAmount, shared } = candidate;
  const expected = Math.abs(entry.amountCents);
  const open = Math.abs(paidOf(payments)) < expected;
  const total = Math.abs(paidOf(payments) + payment.cents);
  const anyTotal = entry.amountVaries || (offAmount && !shared);
  return !byCategory && open && (anyTotal || total * 4 <= expected * 5);
};

const assign = (entries: ScheduleEntry[], rows: Transaction[], today: IsoDate) => {
  const used = new Set<string>();
  const settled = new Map<string, Due["payments"]>();
  for (const candidate of candidates(entries, rows, today).sort(byPreference)) {
    const { entry, dueOn, payment } = candidate;
    const payments = settled.get(keyOf(entry.id, dueOn)) ?? [];
    if (payment.parts.some((t) => used.has(t.id)) || !accepts(candidate, payments)) continue;
    for (const t of payment.parts) used.add(t.id);
    const added = payment.parts.map((t) => ({ transactionId: t.id, cents: t.amountCents }));
    settled.set(keyOf(entry.id, dueOn), [...payments, ...added]);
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
  const settles =
    payments.length > 0 &&
    (entry.amountVaries || paid >= amount || within(paid, amount, SETTLES_PERCENT));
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

export const settle = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): Due[] => {
  const counted = entries.filter(counts);
  const rows = transactions
    .filter((t) => !t.pending && t.amountCents !== 0 && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  // The whole history settles together, so the range asked for never changes an answer.
  const first = rows[0]?.date ?? from;
  const start = addDays(first < from ? first : from, -MARGIN_DAYS);
  const end = addDays(today > to ? today : to, MARGIN_DAYS);
  const settled = assign(counted, rows, today);
  return counted
    .flatMap((entry) =>
      dueDates(entry, start, end)
        .filter((dueOn) => dueOn >= from && dueOn <= to)
        .map((dueOn) => dueOf(entry, dueOn, settled.get(keyOf(entry.id, dueOn)) ?? [], today))
        // Before the anchor only what was paid is history; nothing was owed.
        .filter((due) => due.dueOn >= entry.anchor || due.payments.length > 0),
    )
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.entryId.localeCompare(b.entryId));
};

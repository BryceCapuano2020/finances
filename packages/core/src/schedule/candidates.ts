import { addDays, daysBetween } from "../dates.ts";
import type { Cents, IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { dueDates, windowDays } from "./cadence.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import { chargesForOtherThings } from "./other-charges.ts";
import { normalizePayee, payeeMatches } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

/** One charge, or all of one payer's deposits on one day. */
interface Payment {
  date: IsoDate;
  parts: Transaction[];
  cents: Cents;
}

export interface Candidate {
  entry: ScheduleEntry;
  dueOn: IsoDate;
  payment: Payment;
  byCategory: boolean;
  /** More than 25 percent off the entry's amount. */
  offAmount: boolean;
  /** Another entry answers to the same payee. */
  shared: boolean;
  /** 0 for the entry whose amount is closest among those this payment could settle. */
  rank: number;
  distance: number;
}

const totalOf = (parts: Transaction[]): Cents => parts.reduce((sum, t) => sum + t.amountCents, 0);

const sameSign = (entry: ScheduleEntry, t: Transaction) =>
  Math.sign(t.amountCents) === Math.sign(entry.amountCents);

const running = (entry: ScheduleEntry, date: IsoDate): boolean =>
  entry.endsOn === null || entry.endsOn >= date;

/** The entry a deposit is pay for: the closest amount, then the one with least paid that day. */
const payerOf = (
  entries: ScheduleEntry[],
  t: Transaction,
  groups: Map<string, Transaction[]>,
): ScheduleEntry | undefined => {
  const off = (e: ScheduleEntry) => Math.abs(t.amountCents - e.amountCents);
  const got = (e: ScheduleEntry) => totalOf(groups.get(`${e.id}|${t.date}`) ?? []);
  return entries
    .filter((e) => sameSign(e, t) && running(e, t.date) && payeeMatches(e.payees, t))
    .sort((a, b) => off(a) - off(b) || got(a) - got(b))[0];
};

const paymentsOf = (entries: ScheduleEntry[], rows: Transaction[]) => {
  const groups = new Map<string, Transaction[]>();
  for (const t of rows) {
    const payer = t.amountCents > 0 ? payerOf(entries, t, groups) : undefined;
    const key = payer ? `${payer.id}|${t.date}` : t.id;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()].map((parts) => ({
    date: (parts[0] as Transaction).date,
    parts,
    cents: totalOf(parts),
  }));
};

const entriesFor = (entries: ScheduleEntry[], payment: Payment) => {
  const [first] = payment.parts as [Transaction];
  const signed = entries.filter((e) => sameSign(e, first));
  const named = signed.filter((e) => payeeMatches(e.payees, first));
  if (named.length > 0) return { found: named, byCategory: false };
  const inCategory = entries.filter((e) => e.categoryId === first.categoryId);
  const [only] = inCategory;
  const sole =
    inCategory.length === 1 &&
    only !== undefined &&
    first.categoryId !== null &&
    signed.includes(only) &&
    within(payment.cents, only.amountCents, SETTLES_PERCENT);
  return { found: sole ? [only] : [], byCategory: true };
};

const isRegular = (entry: ScheduleEntry, payment: Payment): boolean =>
  [payment.cents, ...payment.parts.map((t) => t.amountCents)].some((cents) =>
    within(cents, entry.amountCents, SETTLES_PERCENT),
  );

const sharesPayee = (entry: ScheduleEntry, entries: ScheduleEntry[], date: IsoDate): boolean => {
  const mine = new Set(entry.payees.map(normalizePayee));
  return entries.some(
    (other) =>
      other.id !== entry.id &&
      running(other, date) &&
      Math.sign(other.amountCents) === Math.sign(entry.amountCents) &&
      other.payees.some((payee) => mine.has(normalizePayee(payee))),
  );
};

const fits = (
  entry: ScheduleEntry,
  payment: Payment,
  dueOn: IsoDate,
  { shared, mixed }: { shared: boolean; mixed: boolean },
) => {
  if (entry.amountCents > 0) {
    const varied = entry.amountVaries && Math.abs(daysBetween(payment.date, dueOn)) <= SHIFT_DAYS;
    return varied || isRegular(entry, payment);
  }
  const tooBig = Math.abs(payment.cents) * 4 > Math.abs(entry.amountCents) * 5;
  if (entry.amountVaries) return true;
  if (mixed) return isRegular(entry, payment);
  return !shared || !tooBig;
};

export const candidates = (
  entries: ScheduleEntry[],
  rows: Transaction[],
  today: IsoDate,
): Candidate[] => {
  const mixed = new Set(
    entries.filter((e) => e.amountCents < 0 && chargesForOtherThings(e, rows, today)),
  );
  return paymentsOf(entries, rows).flatMap((payment) => {
    const { found, byCategory } = entriesFor(entries, payment);
    const off = (e: ScheduleEntry) => Math.abs(payment.cents - e.amountCents);
    const closest = Math.min(...found.map(off));
    return found.flatMap((entry) => {
      const after = windowDays(entry.cadence);
      const early = entry.amountCents > 0 ? Math.min(SHIFT_DAYS, after) : after;
      const shared = sharesPayee(entry, entries, payment.date);
      return dueDates(entry, addDays(payment.date, -after), addDays(payment.date, early))
        .filter((dueOn) => fits(entry, payment, dueOn, { shared, mixed: mixed.has(entry) }))
        .map((dueOn) => ({
          entry,
          dueOn,
          payment,
          byCategory,
          offAmount: !entry.amountVaries && !isRegular(entry, payment),
          shared,
          rank: off(entry) === closest ? 0 : 1,
          distance: Math.abs(daysBetween(payment.date, dueOn)),
        }));
    });
  });
};

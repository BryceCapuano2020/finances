import type { Cents, IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { windowDays } from "./cadence.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import { lookups } from "./lookups.ts";
import { chargesForOtherThings } from "./other-charges.ts";
import { normalizePayee } from "./payee.ts";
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

/** Which entries each payee is on, so a payment looks only at its own. */
const matcher = (entries: ScheduleEntry[]) => {
  const byPayee = new Map<string, ScheduleEntry[]>();
  for (const entry of entries)
    for (const name of new Set(entry.payees.map(normalizePayee).filter(Boolean)))
      byPayee.set(name, [...(byPayee.get(name) ?? []), entry]);
  const order = new Map(entries.map((e, i) => [e, i]));
  const on = (name: string) => byPayee.get(normalizePayee(name)) ?? [];
  return (t: Transaction): ScheduleEntry[] => {
    const source = on(sourceMerchantOf(t));
    const shown = on(t.merchant);
    if (source.length === 0 && shown.length === 0) return [];
    return [...new Set([...source, ...shown])]
      .filter((e) => sameSign(e, t))
      .sort((a, b) => (order.get(a) as number) - (order.get(b) as number));
  };
};

type Matcher = ReturnType<typeof matcher>;

/** The entry of each category that has only one. */
const soleEntries = (entries: ScheduleEntry[]) => {
  const soles = new Map<string, ScheduleEntry | null>();
  for (const e of entries)
    if (e.categoryId !== null) soles.set(e.categoryId, soles.has(e.categoryId) ? null : e);
  return soles;
};

const entriesFor = (payment: Payment, namedOn: Matcher, soles: ReturnType<typeof soleEntries>) => {
  const [first] = payment.parts as [Transaction];
  const named = namedOn(first);
  if (named.length > 0) return { found: named, byCategory: false };
  const only = first.categoryId === null ? null : soles.get(first.categoryId);
  const sole =
    !!only && sameSign(only, first) && within(payment.cents, only.amountCents, SETTLES_PERCENT);
  return { found: sole ? [only] : [], byCategory: true };
};

/** The entry a deposit is pay for: the closest amount, then the one with least paid that day. */
const payerOf = (
  named: ScheduleEntry[],
  t: Transaction,
  groups: Map<string, Transaction[]>,
): ScheduleEntry | undefined => {
  const off = (e: ScheduleEntry) => Math.abs(t.amountCents - e.amountCents);
  const got = (e: ScheduleEntry) => totalOf(groups.get(`${e.id}|${t.date}`) ?? []);
  return named
    .filter((e) => running(e, t.date))
    .sort((a, b) => off(a) - off(b) || got(a) - got(b))[0];
};

const paymentsOf = (rows: Transaction[], namedOn: Matcher) => {
  const groups = new Map<string, Transaction[]>();
  for (const t of rows) {
    const payer = t.amountCents > 0 ? payerOf(namedOn(t), t, groups) : undefined;
    const key = payer ? `${payer.id}|${t.date}` : t.id;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()].map((parts) => ({
    date: (parts[0] as Transaction).date,
    parts,
    cents: totalOf(parts),
  }));
};

const isRegular = (entry: ScheduleEntry, payment: Payment): boolean =>
  [payment.cents, ...payment.parts.map((t) => t.amountCents)].some((cents) =>
    within(cents, entry.amountCents, SETTLES_PERCENT),
  );

/** The other entries of the same direction that answer to one of an entry's payees. */
const rivalsOf = (entry: ScheduleEntry, entries: ScheduleEntry[]): ScheduleEntry[] => {
  const mine = new Set(entry.payees.map(normalizePayee));
  return entries.filter(
    (other) =>
      other.id !== entry.id &&
      Math.sign(other.amountCents) === Math.sign(entry.amountCents) &&
      other.payees.some((payee) => mine.has(normalizePayee(payee))),
  );
};

const fits = (
  entry: ScheduleEntry,
  payment: Payment,
  daysAway: number,
  { shared, mixed }: { shared: boolean; mixed: boolean },
) => {
  if (entry.amountCents > 0) {
    const varied = entry.amountVaries && Math.abs(daysAway) <= SHIFT_DAYS;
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
  const found = lookups(rows);
  const mixed = new Set(
    entries.filter((e) => e.amountCents < 0 && chargesForOtherThings(e, found, today)),
  );
  const namedOn = matcher(entries);
  const rivals = new Map(entries.map((e) => [e, rivalsOf(e, entries)]));
  const soles = soleEntries(entries);
  return paymentsOf(rows, namedOn).flatMap((payment) => {
    const { found: matched, byCategory } = entriesFor(payment, namedOn, soles);
    if (matched.length === 0) return [];
    const off = (e: ScheduleEntry) => Math.abs(payment.cents - e.amountCents);
    const closest = Math.min(...matched.map(off));
    return matched.flatMap((entry) => {
      const after = windowDays(entry.cadence);
      const early = entry.amountCents > 0 ? Math.min(SHIFT_DAYS, after) : after;
      const shared = (rivals.get(entry) ?? []).some((e) => running(e, payment.date));
      return found
        .near(entry, payment.date, after, early)
        .filter(({ days }) => fits(entry, payment, days, { shared, mixed: mixed.has(entry) }))
        .map(({ dueOn, days }) => ({
          entry,
          dueOn,
          payment,
          byCategory,
          offAmount: !entry.amountVaries && !isRegular(entry, payment),
          shared,
          rank: off(entry) === closest ? 0 : 1,
          distance: Math.abs(days),
        }));
    });
  });
};

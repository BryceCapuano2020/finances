import { dayNumber } from "../dates.ts";
import type { Cents, IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays, graceDays, lateDays, owedFrom, windowDays } from "./cadence.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import type { DueCalendar, DueDay } from "./due-calendar.ts";
import { byName } from "./lookup.ts";
import { chargesForOtherThings } from "./other-charges.ts";
import { knownPayees, namesOf, normalizePayee } from "./payee.ts";
import { type Turn, turnsFor } from "./turns.ts";
import type { ScheduleEntry } from "./types.ts";

const NEVER_ENDS = "9999-12-31";

/** One charge, or all of one payer's deposits on one day. */
interface Payment {
  date: IsoDate;
  parts: Transaction[];
  cents: Cents;
}

export interface Candidate {
  entry: ScheduleEntry;
  due: DueDay;
  payment: Payment;
  byCategory: boolean;
  /** More than 25 percent off the entry's amount. */
  offAmount: boolean;
  /** Another entry answers to the same payee. */
  shared: boolean;
  /** 0 for the entry whose amount is closest among those this payment could settle. */
  rank: number;
  distance: number;
  paidAfter: boolean;
  turn: Turn;
}

const totalOf = (parts: Transaction[]): Cents => parts.reduce((sum, t) => sum + t.amountCents, 0);

const sameSign = (entry: ScheduleEntry, t: Transaction) =>
  Math.sign(t.amountCents) === Math.sign(entry.amountCents);

const running = (entry: ScheduleEntry, date: IsoDate): boolean =>
  entry.endsOn === null || entry.endsOn >= date;

type Named = (names: string[]) => ScheduleEntry[];

/** The entry a deposit is pay for: the closest amount, then the one with least paid that day. */
const payerOf = (
  named: Named,
  t: Transaction,
  paid: Map<string, Cents>,
): ScheduleEntry | undefined => {
  const off = (e: ScheduleEntry) => Math.abs(t.amountCents - e.amountCents);
  const got = (e: ScheduleEntry) => paid.get(`${e.id}|${t.date}`) ?? 0;
  return named(namesOf(t))
    .filter((e) => sameSign(e, t) && running(e, t.date))
    .sort((a, b) => off(a) - off(b) || got(a) - got(b))[0];
};

const paymentsOf = (named: Named, rows: Transaction[]) => {
  const groups = new Map<string, Transaction[]>();
  const paid = new Map<string, Cents>();
  for (const t of rows) {
    const payer = t.amountCents > 0 ? payerOf(named, t, paid) : undefined;
    const key = payer ? `${payer.id}|${t.date}` : t.id;
    const group = groups.get(key);
    if (group) group.push(t);
    else groups.set(key, [t]);
    paid.set(key, (paid.get(key) ?? 0) + t.amountCents);
  }
  return [...groups.values()].map((parts) => ({
    date: (parts[0] as Transaction).date,
    parts,
    cents: totalOf(parts),
  }));
};

const soleInCategory = (entries: ScheduleEntry[]) => {
  const sole = new Map<string, ScheduleEntry | null>();
  for (const e of entries) {
    if (e.categoryId !== null) sole.set(e.categoryId, sole.has(e.categoryId) ? null : e);
  }
  return (categoryId: string | null) => (categoryId === null ? null : sole.get(categoryId));
};

const matcher = (named: Named, soleIn: ReturnType<typeof soleInCategory>) => (payment: Payment) => {
  const [first] = payment.parts as [Transaction];
  const found = named(namesOf(first)).filter((e) => sameSign(e, first));
  if (found.length > 0) return { found, byCategory: false };
  const only = soleIn(first.categoryId);
  const sole =
    only && sameSign(only, first) && within(payment.cents, only.amountCents, SETTLES_PERCENT);
  return { found: sole ? [only] : [], byCategory: true };
};

const isRegular = (entry: ScheduleEntry, payment: Payment): boolean =>
  within(payment.cents, entry.amountCents, SETTLES_PERCENT) ||
  payment.parts.some((t) => within(t.amountCents, entry.amountCents, SETTLES_PERCENT));

const lastRivalDay = (entries: ScheduleEntry[]) => {
  const answering = byName(entries, (e) => e.payees.map(normalizePayee));
  return (entry: ScheduleEntry): IsoDate => {
    const rivals = answering(entry.payees.map(normalizePayee)).filter(
      (other) =>
        other.id !== entry.id && Math.sign(other.amountCents) === Math.sign(entry.amountCents),
    );
    return rivals.reduce((last, other) => {
      const ends = other.endsOn ?? NEVER_ENDS;
      return ends > last ? ends : last;
    }, "");
  };
};

export const atAnEarlierAmount = (entry: ScheduleEntry, dueOn: IsoDate, paidOn: IsoDate) =>
  entry.amountFrom !== null && (dueOn < entry.amountFrom || paidOn < entry.amountFrom);

const fits = (
  entry: ScheduleEntry,
  payment: Payment,
  away: number,
  { shared, mixed, arrived }: { shared: boolean; mixed: boolean; arrived: boolean },
) => {
  if (entry.amountCents > 0) {
    const onDate = arrived && away <= SHIFT_DAYS && payment.cents * 2 >= entry.amountCents;
    return onDate || isRegular(entry, payment);
  }
  const tooBig = Math.abs(payment.cents) * 4 > Math.abs(entry.amountCents) * 5;
  if (entry.amountVaries) return true;
  if (mixed) return isRegular(entry, payment);
  return !shared || !tooBig;
};

const termsOf = (
  entries: ScheduleEntry[],
  rows: Transaction[],
  today: IsoDate,
  calendar: DueCalendar,
) => {
  const rowsNamed = byName(rows, namesOf);
  const rivalsUntil = lastRivalDay(entries);
  return new Map(
    entries.map((entry) => {
      const after = windowDays(entry.cadence);
      const charges = () => rowsNamed(knownPayees(entry.payees)).filter((t) => t.amountCents < 0);
      const terms = {
        after,
        grace: graceDays(entry.cadence),
        late: lateDays(entry.cadence),
        mixed: entry.amountCents < 0 && chargesForOtherThings(entry, charges(), today, calendar),
        sharedUntil: rivalsUntil(entry),
      };
      return [entry, terms] as const;
    }),
  );
};

type Terms = NonNullable<ReturnType<ReturnType<typeof termsOf>["get"]>>;

/** Regular pay reaches the next payday as early as a bill does, the rest only a shifted day. */
const earlyDays = (entry: ScheduleEntry, { after, grace }: Terms, regular: boolean): number => {
  if (entry.amountCents < 0) return after;
  return regular ? grace : Math.min(SHIFT_DAYS, after);
};

/** Whether a payday already had its pay before this one, which makes this one extra. */
const paidAgain = (
  entry: ScheduleEntry,
  due: DueDay,
  lastPaid: number | undefined,
  calendar: DueCalendar,
): boolean => {
  if (lastPaid === undefined) return false;
  const cycle = Math.ceil(cycleDays(entry.cadence));
  const previous = calendar(entry, due.day - 2 * cycle, due.day - 1).at(-1);
  return previous !== undefined && lastPaid >= previous.day - SHIFT_DAYS;
};

export const candidates = (
  entries: ScheduleEntry[],
  rows: Transaction[],
  today: IsoDate,
  calendar: DueCalendar,
): Candidate[] => {
  const named = byName(entries, (e) => knownPayees(e.payees));
  const entriesFor = matcher(named, soleInCategory(entries));
  const terms = termsOf(entries, rows, today, calendar);
  const all: Candidate[] = [];
  const firstPaid = new Map<ScheduleEntry, IsoDate>();
  const lastPay = new Map<ScheduleEntry, number>();
  for (const payment of paymentsOf(named, rows)) {
    const { found, byCategory } = entriesFor(payment);
    const off = (e: ScheduleEntry) => Math.abs(payment.cents - e.amountCents);
    const closest = found.reduce((least, e) => Math.min(least, off(e)), Number.POSITIVE_INFINITY);
    const paidDay = dayNumber(payment.date);
    const todayDay = dayNumber(today);
    for (const entry of found) {
      const term = terms.get(entry) as NonNullable<ReturnType<typeof terms.get>>;
      const { after, late, mixed, sharedUntil } = term;
      const shared = sharedUntil >= payment.date;
      const regular = isRegular(entry, payment);
      const offAmount = !entry.amountVaries && !regular;
      const pay = entry.amountCents > 0;
      const bonus = pay && !regular;
      const early = earlyDays(entry, term, regular);
      const rank = off(entry) === closest ? 0 : 1;
      for (const due of calendar(entry, paidDay - Math.max(after, late), paidDay + early)) {
        const distance = Math.abs(paidDay - due.day);
        const arrived = paidDay >= due.day || todayDay > due.day;
        const earlier = !byCategory && atAnEarlierAmount(entry, due.dueOn, payment.date);
        if (!earlier && !fits(entry, payment, distance, { shared, mixed, arrived })) continue;
        const ahead = due.day - paidDay > SHIFT_DAYS;
        if (pay && ahead && paidAgain(entry, due, lastPay.get(entry), calendar)) continue;
        const paidAfter = paidDay > due.day;
        const paidSince = firstPaid.get(entry) ?? payment.date;
        if (paidSince === payment.date) firstPaid.set(entry, payment.date);
        const owed = due.dueOn >= owedFrom(entry) || paidSince <= due.dueOn;
        const candidate = { entry, due, payment, byCategory, offAmount, shared, rank, distance };
        for (const turn of turnsFor(term, paidDay - due.day, owed, bonus)) {
          all.push({ ...candidate, paidAfter, turn });
        }
      }
      if (pay && regular) lastPay.set(entry, paidDay);
    }
  }
  return all;
};

export const claimants = (entries: ScheduleEntry[]) => {
  const named = byName(entries, (e) => knownPayees(e.payees));
  const entriesFor = matcher(named, soleInCategory(entries));
  return (t: Transaction): ScheduleEntry[] =>
    entriesFor({ date: t.date, parts: [t], cents: t.amountCents }).found;
};

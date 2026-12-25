import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { OlderSpend, Snapshot, Transaction } from "../domain.ts";
import { countedAs, countedTransactions } from "../flows/counted.ts";
import { pinUnposted } from "../flows/never-posted.ts";
import { duesIn, LONGEST_LATE_MONTHS } from "./dues.ts";

const taken = new WeakMap<Snapshot, Map<string, number>>();

const isFixed = (snapshot: Snapshot): ((categoryId: string | null) => boolean) => {
  const ids = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return (categoryId) => ids.has(categoryId ?? "");
};

const settledByBills = (snapshot: Snapshot): Map<string, number> => {
  if (!snapshot.schedule?.length) return new Map();
  const first = snapshot.transactions.reduce(
    (date, t) => (t.date < date ? t.date : date),
    snapshot.asOf,
  );
  const fixed = isFixed(snapshot);
  const cents = new Map<string, number>();
  const dues = duesIn(
    snapshot,
    `${addMonths(monthOf(first), -LONGEST_LATE_MONTHS)}-01`,
    monthEnd(addMonths(monthOf(snapshot.asOf), 1)),
    snapshot.asOf,
  );
  for (const due of dues) {
    if (due.kind === "paycheck" || fixed(due.entry.categoryId)) continue;
    for (const payment of due.payments)
      cents.set(payment.transactionId, (cents.get(payment.transactionId) ?? 0) - payment.cents);
  }
  return cents;
};

const takenByBills = (snapshot: Snapshot): Map<string, number> => {
  const known = taken.get(snapshot) ?? settledByBills(snapshot);
  taken.set(snapshot, known);
  return new Map(known);
};

/**
 * What bills took from each counted line, so paybacks have come off their charge first. Fixed
 * categories keep their money, since views that drop bills drop them whole.
 */
export const billCents = (snapshot: Snapshot, counted: Transaction[]): Map<string, number> => {
  const left = takenByBills(snapshot);
  const fixed = isFixed(snapshot);
  const lines = new Map<string, number>();
  for (const t of counted) {
    const id = t.splitOf ?? t.id;
    const rest = left.get(id) ?? 0;
    const cents = fixed(t.categoryId) ? 0 : Math.min(rest, Math.max(0, -t.amountCents));
    if (cents === 0) continue;
    left.set(id, rest - cents);
    lines.set(t.id, cents);
  }
  return lines;
};

export const lessBills = (snapshot: Snapshot, counted: Transaction[]): Transaction[] => {
  const lines = billCents(snapshot, counted);
  return counted.flatMap((t) => {
    const amountCents = t.amountCents + (lines.get(t.id) ?? 0);
    if (amountCents === t.amountCents) return [t];
    return amountCents === 0 ? [] : [{ ...t, amountCents }];
  });
};

/**
 * Kept totals of older months without the part that bills took. A category made fixed since they
 * were loaded keeps its money, as its loaded rows do.
 */
export const olderLessBills = (snapshot: Snapshot, older: OlderSpend): OlderSpend => {
  const fixed = isFixed(snapshot);
  const less = <T extends OlderSpend["totals"][number]>(totals: T[]): T[] =>
    totals.flatMap((total) => {
      const { billCents: taken, ...rest } = total;
      if (!taken || fixed(total.categoryId)) return [total];
      return rest.cents === taken ? [] : [{ ...(rest as T), cents: rest.cents - taken }];
    });
  return {
    ...older,
    totals: less(older.totals),
    ...(older.days ? { days: less(older.days) } : {}),
  };
};

const cache = new WeakMap<Snapshot, Snapshot>();

/** The snapshot as views that drop bills count it. The rows stay, so history starts where it did. */
export const withoutBillMoney = (snapshot: Snapshot): Snapshot => {
  const known = cache.get(snapshot);
  if (known) return known;
  const pinned = pinUnposted(snapshot);
  const counted = countedTransactions(pinned, true);
  const rest = {
    ...pinned,
    ...(pinned.older ? { older: olderLessBills(pinned, pinned.older) } : {}),
    transactions: countedAs([...pinned.transactions], lessBills(pinned, counted)),
  };
  cache.set(snapshot, rest);
  return rest;
};

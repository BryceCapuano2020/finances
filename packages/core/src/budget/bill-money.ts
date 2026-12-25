import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { pinUnposted } from "../flows/never-posted.ts";
import { duesIn, LONGEST_LATE_MONTHS } from "./dues.ts";

const isFixed = (snapshot: Snapshot): ((categoryId: string | null) => boolean) => {
  const ids = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return (categoryId) => ids.has(categoryId ?? "");
};

const takenByBills = (snapshot: Snapshot): Map<string, number> => {
  const first = snapshot.transactions.reduce(
    (date, t) => (t.date < date ? t.date : date),
    snapshot.asOf,
  );
  const fixed = isFixed(snapshot);
  const taken = new Map<string, number>();
  const dues = duesIn(
    snapshot,
    `${addMonths(monthOf(first), -LONGEST_LATE_MONTHS)}-01`,
    monthEnd(addMonths(monthOf(snapshot.asOf), 1)),
    snapshot.asOf,
  );
  for (const due of dues) {
    if (due.kind === "paycheck" || fixed(due.entry.categoryId)) continue;
    for (const payment of due.payments)
      taken.set(payment.transactionId, (taken.get(payment.transactionId) ?? 0) - payment.cents);
  }
  return taken;
};

const reduced = (t: Transaction, cents: number): Transaction => {
  let left = cents;
  const splits = t.splits?.map((split) => {
    const part = Math.min(left, Math.max(0, -split.amountCents));
    left -= part;
    return { ...split, amountCents: split.amountCents + part };
  });
  return { ...t, amountCents: t.amountCents + cents, ...(splits ? { splits } : {}) };
};

const cache = new WeakMap<Snapshot, Snapshot>();

export const withoutBillMoney = (snapshot: Snapshot): Snapshot => {
  const known = cache.get(snapshot);
  if (known) return known;
  const pinned = pinUnposted(snapshot);
  const taken = takenByBills(pinned);
  const fixed = isFixed(pinned);
  const rest =
    taken.size === 0
      ? pinned
      : {
          ...pinned,
          transactions: pinned.transactions.flatMap((t) => {
            const cents = taken.get(t.id) ?? 0;
            if (cents === 0 || fixed(t.categoryId)) return [t];
            const left = reduced(t, cents);
            return left.amountCents === 0 ? [] : [left];
          }),
        };
  cache.set(snapshot, rest);
  return rest;
};

export const lessBillMoney = (snapshot: Snapshot, counted: Transaction[]): Transaction[] => {
  const taken = takenByBills(snapshot);
  return counted.flatMap((t) => {
    const key = t.splitOf ?? t.id;
    const part = Math.min(taken.get(key) ?? 0, Math.max(0, -t.amountCents));
    if (part === 0) return [t];
    taken.set(key, (taken.get(key) ?? 0) - part);
    const amountCents = t.amountCents + part;
    return amountCents === 0 ? [] : [{ ...t, amountCents }];
  });
};

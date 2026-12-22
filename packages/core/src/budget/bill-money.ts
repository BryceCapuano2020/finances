import { monthEnd, monthOf } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { duesIn } from "./dues.ts";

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
    `${monthOf(first)}-01`,
    monthEnd(monthOf(snapshot.asOf)),
    snapshot.asOf,
  );
  for (const due of dues) {
    if (due.kind === "paycheck" || fixed(due.entry.categoryId)) continue;
    let left = Math.min(due.paidCents, due.expectedCents);
    for (const payment of due.payments) {
      const cents = Math.min(left, -payment.cents);
      left -= cents;
      taken.set(payment.transactionId, (taken.get(payment.transactionId) ?? 0) + cents);
    }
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
  const taken = takenByBills(snapshot);
  const fixed = isFixed(snapshot);
  const rest =
    taken.size === 0
      ? snapshot
      : {
          ...snapshot,
          transactions: snapshot.transactions.flatMap((t) => {
            const cents = taken.get(t.id) ?? 0;
            if (cents === 0 || fixed(t.categoryId)) return [t];
            const left = reduced(t, cents);
            return left.amountCents === 0 ? [] : [left];
          }),
        };
  cache.set(snapshot, rest);
  return rest;
};

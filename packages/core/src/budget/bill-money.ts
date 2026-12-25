import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { OlderSpend, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { pinUnposted } from "../flows/never-posted.ts";
import { countedEntries, duesIn, LONGEST_LATE_MONTHS } from "./dues.ts";

const isFixed = (snapshot: Snapshot): ((categoryId: string | null) => boolean) => {
  const ids = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return (categoryId) => ids.has(categoryId ?? "");
};

const takenByBills = (snapshot: Snapshot): Map<string, number> => {
  if (countedEntries(snapshot).length === 0) return new Map();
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

export const lessOlderBills = (
  older: OlderSpend,
  skips: (categoryId: string | null) => boolean = () => false,
): OlderSpend => {
  const less = <T extends OlderSpend["totals"][number]>(total: T): T => {
    const { bill, ...held } = total;
    const filed = total.filedAs === undefined ? total.categoryId : total.filedAs;
    return bill && !skips(filed) ? ({ ...held, cents: total.cents - bill } as T) : total;
  };
  return {
    ...older,
    totals: older.totals.map(less),
    ...(older.days ? { days: older.days.map(less) } : {}),
  };
};

const cache = new WeakMap<Snapshot, Snapshot>();

export const withoutBillMoney = (snapshot: Snapshot): Snapshot => {
  const known = cache.get(snapshot);
  if (known) return known;
  const pinned = pinUnposted(snapshot);
  const taken = takenByBills(pinned);
  const fixed = isFixed(pinned);
  const rows =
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
  const older = pinned.older && lessOlderBills(pinned.older, fixed);
  const rest = older ? { ...rows, older } : rows;
  cache.set(snapshot, rest);
  return rest;
};

const billParts = (snapshot: Snapshot, counted: Transaction[]): number[] => {
  const taken = takenByBills(snapshot);
  return counted.map((t) => {
    const key = t.splitOf ?? t.id;
    const part = Math.min(taken.get(key) ?? 0, Math.max(0, -t.amountCents));
    if (part) taken.set(key, (taken.get(key) ?? 0) - part);
    return part;
  });
};

export const billMoneyByRow = (snapshot: Snapshot): Map<string, number> => {
  const pinned = pinUnposted(snapshot);
  const counted = countedTransactions(pinned, true);
  const parts = billParts(pinned, counted);
  return new Map(counted.map((t, i) => [t.id, parts[i] ?? 0]));
};

export const lessBillMoney = (snapshot: Snapshot, counted: Transaction[]): Transaction[] => {
  const parts = billParts(snapshot, counted);
  return counted.flatMap((t, i) => {
    const part = parts[i] ?? 0;
    if (part === 0) return [t];
    const amountCents = t.amountCents + part;
    return amountCents === 0 ? [] : [{ ...t, amountCents }];
  });
};

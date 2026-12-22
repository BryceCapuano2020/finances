import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { olderTotalsIn } from "./older-range.ts";

export const UNCATEGORIZED = "Uncategorized";

export const isUncategorized = (snapshot: Snapshot, t: Transaction): boolean =>
  !snapshot.categories.some((c) => c.id === t.categoryId);

const idsOfKind = (snapshot: Snapshot, kind: "income" | "expense"): Set<string> =>
  new Set(snapshot.categories.filter((c) => c.kind === kind).map((c) => c.id));

export const expenseTransactions = (snapshot: Snapshot, withPending = false): Transaction[] => {
  const ids = idsOfKind(snapshot, "expense");
  const known = new Set(snapshot.categories.map((c) => c.id));
  return countedTransactions(snapshot, withPending).filter((t) =>
    t.categoryId === null || !known.has(t.categoryId) ? true : ids.has(t.categoryId),
  );
};

export const incomeTransactions = (snapshot: Snapshot): Transaction[] => {
  const ids = idsOfKind(snapshot, "income");
  return countedTransactions(snapshot).filter(
    (t) => t.categoryId !== null && ids.has(t.categoryId),
  );
};

export const spentCents = (transactions: Transaction[]): number =>
  0 - transactions.reduce((total, t) => total + t.amountCents, 0);

export const inMonth = (transactions: Transaction[], month: IsoMonth): Transaction[] =>
  transactions.filter((t) => monthOf(t.date) === month);

const firstMonth = (snapshot: Snapshot): IsoMonth | null =>
  snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? null;

export const completeMonthsBefore = (
  snapshot: Snapshot,
  month: IsoMonth,
  count: number,
): IsoMonth[] => {
  const start = firstMonth(snapshot);
  const months: IsoMonth[] = [];
  for (let i = count; i >= 1; i -= 1) months.push(addMonths(month, -i));
  return months.filter((m) => start !== null && m >= start);
};

/** True when the owner (or a rule) hid the row from reports. */
export const isExcluded = (t: Pick<Transaction, "countAsSpending">): boolean =>
  t.countAsSpending === false;

export const countedIn = (expenses: Transaction[], month: IsoMonth): Transaction[] => {
  return inMonth(expenses, month).filter((t) => !isExcluded(t));
};

export const countedSpending = (
  snapshot: Snapshot,
  month: IsoMonth,
  withPending = false,
): Transaction[] => countedIn(expenseTransactions(snapshot, withPending), month);

const monthsIn = (from: IsoDate, to: IsoDate): IsoMonth[] => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) months.push(m);
  return months;
};

export const spendingRowsIn = (snapshot: Snapshot, from: IsoDate, to: IsoDate): Transaction[] => {
  const expenses = expenseTransactions(snapshot, true);
  return monthsIn(from, to)
    .flatMap((m) => countedIn(expenses, m))
    .filter((t) => t.date >= from && t.date <= to);
};

export const spentInRange = (snapshot: Snapshot, from: IsoDate, to: IsoDate): Cents =>
  olderTotalsIn(snapshot, from, to).reduce((sum, t) => sum + t.cents, 0) +
  spentCents(spendingRowsIn(snapshot, from, to));

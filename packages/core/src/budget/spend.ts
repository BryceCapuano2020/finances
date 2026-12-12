import { addMonths, monthOf } from "../dates.ts";
import type { IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { bigRefunds } from "../flows/refunds.ts";
import { linkPaybacks } from "./paybacks.ts";

const idsOfKind = (snapshot: Snapshot, kind: "income" | "expense"): Set<string> =>
  new Set(snapshot.categories.filter((c) => c.kind === kind).map((c) => c.id));

export const expenseTransactions = (snapshot: Snapshot): Transaction[] => {
  const ids = idsOfKind(snapshot, "expense");
  return countedTransactions(snapshot).filter(
    (t) => t.categoryId !== null && ids.has(t.categoryId),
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

export const flexOnly = (snapshot: Snapshot, transactions: Transaction[]): Transaction[] => {
  const fixed = new Set(
    snapshot.categories
      .filter((c) => c.variability === "fixed" || c.variability === "non_monthly")
      .map((c) => c.id),
  );
  return transactions.filter((t) => !fixed.has(t.categoryId ?? ""));
};

export const countedIn = (
  snapshot: Snapshot,
  expenses: Transaction[],
  month: IsoMonth,
): Transaction[] => {
  const held = new Set(bigRefunds(snapshot, month));
  return inMonth(linkPaybacks(expenses), month).filter(
    (t) => t.countAsSpending !== false && !held.has(t.id),
  );
};

export const countedSpending = (snapshot: Snapshot, month: IsoMonth): Transaction[] =>
  countedIn(snapshot, expenseTransactions(snapshot), month);

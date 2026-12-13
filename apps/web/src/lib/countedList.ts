import { countedSpending, type IsoDate, type IsoMonth, monthOf } from "@finances/core";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

export const countedAmounts = (
  snapshot: Snapshot,
  months: Iterable<IsoMonth>,
): Map<string, number> => {
  const amounts = new Map<string, number>();
  for (const month of new Set(months)) {
    for (const t of countedSpending(coreSnapshot(snapshot), month, true)) {
      amounts.set(t.id, t.amountCents);
    }
  }
  return amounts;
};

export const spentOf = (rows: Transaction[], amounts?: Map<string, number>): number =>
  rows.reduce((total, t) => total - (amounts?.get(t.id) ?? t.amountCents), 0);

export const daySpent = (snapshot: Snapshot, rows: Transaction[]): Map<IsoDate, number> => {
  const amounts = countedAmounts(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const spent = new Map<IsoDate, number>();
  for (const t of rows) {
    const cents = amounts.get(t.id);
    if (cents !== undefined) spent.set(t.date, (spent.get(t.date) ?? 0) - cents);
  }
  return spent;
};

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const ids = new Set(countedSpending(coreSnapshot(snapshot), month, true).map((t) => t.id));
  return snapshot.transactions.filter((t) => ids.has(t.id));
};

export const breakdownHref = (month: IsoMonth, categoryId: string): string =>
  `#/spending/transactions?${new URLSearchParams({ cat: categoryId, counted: month })}`;

import { countedSpending, type IsoDate, type IsoMonth, monthOf } from "@finances/core";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

export const spentOf = (rows: Transaction[]): number =>
  rows.reduce((total, t) => total - t.amountCents, 0);

export const daySpent = (snapshot: Snapshot, dates: IsoDate[]): Map<IsoDate, number> => {
  const spent = new Map<IsoDate, number>();
  for (const month of new Set(dates.map(monthOf))) {
    for (const t of countedSpending(coreSnapshot(snapshot), month, true)) {
      spent.set(t.date, (spent.get(t.date) ?? 0) - t.amountCents);
    }
  }
  return spent;
};

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const ids = new Set(countedSpending(coreSnapshot(snapshot), month, true).map((t) => t.id));
  return snapshot.transactions.filter((t) => ids.has(t.id));
};

export const breakdownHref = (month: IsoMonth, categoryId: string): string =>
  `#/spending/transactions?${new URLSearchParams({ cat: categoryId, counted: month })}`;

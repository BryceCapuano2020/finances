import { countedByParent, type DayTotals, dayTotals, type IsoMonth } from "@finances/core";
import { viewOptions } from "./format.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

export const dayShown = (snapshot: Snapshot, rows: Transaction[]): DayTotals =>
  dayTotals(coreSnapshot(snapshot), rows, viewOptions());

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const counted = countedByParent(coreSnapshot(snapshot), [month]);
  return snapshot.transactions.filter((t) => counted.has(t.id));
};

export const breakdownHref = (month: IsoMonth, categoryId: string): string =>
  `#/spending/transactions?${new URLSearchParams({ cat: categoryId, counted: month })}`;

import { type DayTotals, dayTotals, type IsoMonth } from "@finances/core";
import { countedRows as counted } from "@finances/views/counted-rows";
import { viewOptions } from "./format.ts";
import { brandTransactions, coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

export const dayShown = (
  snapshot: Snapshot,
  rows: Transaction[],
  categoryIds?: string[],
): DayTotals => dayTotals(coreSnapshot(snapshot), rows, { ...viewOptions(), categoryIds });

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Transaction[] =>
  brandTransactions(counted(coreSnapshot(snapshot), month));

export const breakdownHref = (month: IsoMonth, categoryId: string): string =>
  `#/spending/transactions?${new URLSearchParams({ cat: categoryId, counted: month })}`;

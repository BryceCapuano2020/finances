import {
  type Cents,
  categoryMonthly,
  type IsoDate,
  type IsoMonth,
  merchantAverageCents,
  merchantMonthly,
  type Snapshot,
} from "@finances/core";
import { coreTransactions, sourceKey, type Transaction } from "./merchant.ts";

export const categoryTrend = (snapshot: Snapshot, categoryId: string, month: IsoMonth): number[] =>
  categoryMonthly(snapshot, categoryId, month).map((m) => m.cents);

export const hasHistory = (values: number[]): boolean => values.some((v) => v > 0);

export interface MerchantTrend {
  values: number[];
  avgMonthCents: Cents | undefined;
}

export const merchantId = (tx: Transaction): string => sourceKey(tx);

export const merchantTrend = (
  transactions: Transaction[],
  merchantId: string,
  asOf: IsoDate,
): MerchantTrend => {
  const core = coreTransactions(transactions);
  const values = merchantMonthly(core, merchantId, asOf).map((m) => m.cents);
  return { values, avgMonthCents: merchantAverageCents(core, merchantId, asOf) || undefined };
};

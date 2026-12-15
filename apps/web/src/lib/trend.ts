import {
  addMonths,
  type Cents,
  countedSpending,
  type IsoDate,
  type IsoMonth,
  merchantMonthly,
  type Snapshot,
} from "@finances/core";
import { coreTransactions, merchantKey, type Transaction } from "./merchant.ts";

const TREND_MONTHS = 12;

export const categoryTrend = (snapshot: Snapshot, categoryId: string, month: IsoMonth): number[] =>
  Array.from({ length: TREND_MONTHS }, (_, i) => addMonths(month, i + 1 - TREND_MONTHS)).map((m) =>
    countedSpending(snapshot, m, true)
      .filter((t) => t.categoryId === categoryId)
      .reduce((sum, t) => sum - t.amountCents, 0),
  );

export const hasHistory = (values: number[]): boolean => values.some((v) => v > 0);

export interface MerchantTrend {
  values: number[];
  avgMonthCents: Cents;
}

export const merchantId = (tx: Transaction): string => merchantKey(tx.merchant);

export const merchantTrend = (
  transactions: Transaction[],
  merchantId: string,
  asOf: IsoDate,
): MerchantTrend => {
  const values = merchantMonthly(coreTransactions(transactions), merchantId, asOf).map(
    (m) => m.cents,
  );
  const total = values.reduce((sum, v) => sum + v, 0);
  return { values, avgMonthCents: Math.round(total / values.length) };
};

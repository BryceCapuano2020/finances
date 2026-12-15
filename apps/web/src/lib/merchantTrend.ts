import { type Cents, type IsoDate, merchantMonthly } from "@finances/core";
import { coreTransactions, merchantKey, type Transaction } from "./merchant.ts";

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

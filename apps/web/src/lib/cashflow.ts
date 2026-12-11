import type { Category, IsoDate, Transaction } from "@finances/core";
import { type CashFlow, cashFlow as coreCashFlow } from "@finances/core";

export type { CashFlow, FlowLink, FlowNode } from "@finances/core";

const MIN_INCOME_SHARE = 0.1;
const DAYS_PER_MONTH = 30;

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

export const cashFlow = (
  categories: Category[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
): CashFlow =>
  coreCashFlow(
    {
      asOf: to,
      accounts: [],
      categories,
      transactions,
      budget: [],
      recurring: [],
      goals: [],
      rules: [],
      holdings: [],
    },
    from,
    to,
  );

export const displayedSavingsRate = (
  month: Pick<CashFlow, "incomeCents" | "savingsRate">,
  trailing: Pick<CashFlow, "incomeCents">,
  trailingDays: number,
): number | null => {
  const monthlyAverage = trailing.incomeCents / (trailingDays / DAYS_PER_MONTH);
  return month.incomeCents < monthlyAverage * MIN_INCOME_SHARE
    ? null
    : clampRate(month.savingsRate);
};

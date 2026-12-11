import type { BudgetSettings, IsoMonth, Snapshot } from "../domain.ts";
import { expenseTransactions, incomeTransactions, inMonth, spentCents } from "./spend.ts";

export interface SavingsProgress {
  incomeCents: number;
  expenseCents: number;
  savedCents: number;
  targetCents: number;
  rate: number | null;
}

export const savingsProgress = (
  snapshot: Snapshot,
  month: IsoMonth,
  settings: BudgetSettings,
): SavingsProgress => {
  const incomeCents = -spentCents(inMonth(incomeTransactions(snapshot), month));
  const expenseCents = spentCents(inMonth(expenseTransactions(snapshot), month));
  const savedCents = incomeCents - expenseCents;
  return {
    incomeCents,
    expenseCents,
    savedCents,
    targetCents: settings.savingsTargetCents,
    rate: incomeCents > 0 ? savedCents / incomeCents : null,
  };
};

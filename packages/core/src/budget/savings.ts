import type { BudgetSettings, IsoMonth, Snapshot } from "../domain.ts";
import { monthSummary } from "./month-summary.ts";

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
  const { incomeCents, expenseCents, savedCents, savingsRate } = monthSummary(snapshot, month);
  return {
    incomeCents,
    expenseCents,
    savedCents,
    targetCents: settings.savingsTargetCents,
    rate: incomeCents > 0 ? savingsRate : null,
  };
};

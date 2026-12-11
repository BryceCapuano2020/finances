import type { BudgetSettings, IsoMonth, Snapshot } from "../domain.ts";
import { budgetFor } from "./for-month.ts";
import { expenseTransactions, inMonth, spentCents } from "./spend.ts";

export interface CapStatus {
  categoryId: string;
  plannedCents: number;
  spentCents: number;
  remainingCents: number;
  over: boolean;
}

export const capStatus = (
  snapshot: Snapshot,
  month: IsoMonth,
  settings: BudgetSettings,
): CapStatus[] => {
  const lines = budgetFor(snapshot, month);
  const expenses = inMonth(expenseTransactions(snapshot), month);
  return settings.cappedCategoryIds.map((categoryId) => {
    const line = lines.find((l) => l.categoryId === categoryId);
    const plannedCents = (line?.plannedCents ?? 0) + (line?.rolloverCents ?? 0);
    const spent = spentCents(expenses.filter((t) => t.categoryId === categoryId));
    return {
      categoryId,
      plannedCents,
      spentCents: spent,
      remainingCents: plannedCents - spent,
      over: spent > plannedCents,
    };
  });
};

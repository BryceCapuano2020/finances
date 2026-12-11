import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";

export const budgetFor = (snapshot: Snapshot, month: IsoMonth): BudgetLine[] =>
  snapshot.budget.filter((line) => line.month === month);

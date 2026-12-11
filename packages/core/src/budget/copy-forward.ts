import type { BudgetLine, IsoMonth } from "../domain.ts";

export const copyForward = (
  budget: BudgetLine[],
  fromMonth: IsoMonth,
  toMonth: IsoMonth,
): BudgetLine[] =>
  budget
    .filter((l) => l.month === fromMonth)
    .map((l) => ({ ...l, month: toMonth, rolloverCents: 0 }));

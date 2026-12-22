import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";
import { type BillRow, billTotalCents } from "./bills.ts";
import { budgetFor } from "./for-month.ts";

export const linesLessBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  bills: BillRow[],
): Map<string, BudgetLine> => {
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  for (const bill of bills) {
    const line = lines.get(bill.categoryId);
    if (!line) continue;
    const total = billTotalCents(bill);
    const planned = Math.min(total, Math.max(0, line.plannedCents));
    const rolled = Math.min(total - planned, Math.max(0, line.rolloverCents));
    lines.set(bill.categoryId, {
      ...line,
      plannedCents: line.plannedCents - planned,
      rolloverCents: line.rolloverCents - rolled,
    });
  }
  return lines;
};

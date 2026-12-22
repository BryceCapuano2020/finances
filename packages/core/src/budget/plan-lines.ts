import type { BudgetLine, IsoMonth, Snapshot } from "../domain.ts";
import { type BillRow, billTotalCents } from "./bills.ts";
import { budgetFor } from "./for-month.ts";

export const linesLessBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  bills: BillRow[],
): Map<string, BudgetLine> => {
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const flexible = new Set(
    snapshot.categories
      .filter((c) => (c.variability ?? "flexible") === "flexible")
      .map((c) => c.id),
  );
  for (const bill of bills) {
    const line = lines.get(bill.categoryId);
    if (!line) continue;
    const rollover = flexible.has(bill.categoryId) ? 0 : line.rolloverCents;
    const room = Math.max(0, line.plannedCents + rollover);
    const taken = Math.min(billTotalCents(bill), room);
    const planned = Math.min(taken, Math.max(0, line.plannedCents));
    lines.set(bill.categoryId, {
      ...line,
      plannedCents: line.plannedCents - planned,
      rolloverCents: line.rolloverCents - (taken - planned),
    });
  }
  return lines;
};

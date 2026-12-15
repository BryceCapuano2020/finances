import { isExpense } from "../categorize/category-kind.ts";
import { monthOf } from "../dates.ts";
import type { IsoMonth, Snapshot } from "../domain.ts";
import { countedTransactions } from "./counted.ts";

export const bigRefunds = (snapshot: Snapshot, month: IsoMonth): string[] => {
  const expenseIds = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const rows = countedTransactions(snapshot).filter(
    (t) => monthOf(t.date) === month && t.categoryId !== null && expenseIds.has(t.categoryId),
  );
  const outflows = new Map<string, number>();
  for (const t of rows) {
    if (t.amountCents < 0) {
      outflows.set(t.categoryId ?? "", (outflows.get(t.categoryId ?? "") ?? 0) - t.amountCents);
    }
  }
  return rows
    .filter(
      (t) =>
        t.amountCents > 0 &&
        !t.splitOf &&
        t.countAsSpending === undefined &&
        t.amountCents > (outflows.get(t.categoryId ?? "") ?? 0),
    )
    .map((t) => t.id);
};

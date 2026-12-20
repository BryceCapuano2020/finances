import { isExpense } from "../categorize/category-kind.ts";
import { monthOf } from "../dates.ts";
import type { IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "./counted.ts";

// `counted` is the snapshot's counted transactions. A caller that asks about several months passes
// it, so the whole ledger is not netted and filtered again for each month.
export const bigRefunds = (
  snapshot: Snapshot,
  month: IsoMonth,
  counted: Transaction[] = countedTransactions(snapshot),
): string[] => {
  const expenseIds = new Set(snapshot.categories.filter(isExpense).map((c) => c.id));
  const rows = counted.filter(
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

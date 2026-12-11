import type { IsoMonth, Snapshot } from "../domain.ts";
import { completeMonthsBefore, expenseTransactions, inMonth, spentCents } from "./spend.ts";
import { median } from "./stats.ts";

const NORMAL_MONTHS = 6;

export interface CategoryNormal {
  categoryId: string;
  normalCents: number;
  monthToDateCents: number;
  drift: number | null;
}

export const categoryNormals = (snapshot: Snapshot, month: IsoMonth): CategoryNormal[] => {
  const expenses = expenseTransactions(snapshot);
  const months = completeMonthsBefore(snapshot, month, NORMAL_MONTHS);
  return snapshot.categories
    .filter((c) => c.kind === "expense")
    .map((c) => {
      const own = expenses.filter((t) => t.categoryId === c.id);
      const history = months.map((m) => spentCents(inMonth(own, m)));
      const normalCents = median(history);
      const monthToDateCents = spentCents(inMonth(own, month));
      const hasHistory = own.some((t) => months.includes(t.date.slice(0, 7)));
      const drift =
        hasHistory && normalCents > 0 ? (monthToDateCents - normalCents) / normalCents : null;
      return { categoryId: c.id, normalCents, monthToDateCents, drift };
    });
};

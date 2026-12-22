import { type BillRow, billTotalCents } from "../budget/bills.ts";
import { budgetFor } from "../budget/for-month.ts";
import { type BillClaim, claimedCents } from "../budget/plan-lines.ts";
import type { Category, IsoMonth, Snapshot } from "../domain.ts";
import type { PlanEdit } from "./cell-edit.ts";

export const planEdits = (
  snapshot: Snapshot,
  month: IsoMonth,
  claims: Map<string, BillClaim>,
  shownTotal: (bill: BillRow) => number,
) => {
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  return (category: Category, bill: BillRow | undefined): PlanEdit | null => {
    const line = lines.get(category.id);
    const rollover = line?.rolloverCents ?? 0;
    const edit = (
      addCents: number,
      clearCents: number,
      floorCents = 0,
      bareBelowCents = 0,
    ): PlanEdit => ({
      kind: "plan",
      categoryId: category.id,
      lineCents: line?.plannedCents ?? 0,
      addCents,
      clearCents,
      floorCents,
      bareBelowCents,
    });
    if (bill) {
      if (bill.scheduledCents > billTotalCents(bill)) return null;
      return edit(shownTotal(bill), shownTotal(bill));
    }
    if (category.variability === "fixed") return edit(-rollover, 0, Math.max(0, rollover));
    const claim = claims.get(category.id);
    const add = claim ? claimedCents(claim) : 0;
    const flexible = (category.variability ?? "flexible") === "flexible";
    const bare = flexible ? 0 : Math.max(0, -rollover);
    return edit(add, bare > 0 ? 0 : add, 0, bare);
  };
};

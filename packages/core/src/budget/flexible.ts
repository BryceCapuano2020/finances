import type { IsoMonth, Snapshot } from "../domain.ts";
import { flexibleOnly } from "./calendar.ts";
import { countedSpending, isUncategorized, spentCents } from "./spend.ts";

export const includedFlexible = (snapshot: Snapshot): Snapshot => {
  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  const flexible = flexibleOnly(snapshot);
  return {
    ...flexible,
    transactions: flexible.transactions.filter((t) => !off.has(t.categoryId ?? "")),
  };
};

export const uncategorizedFlexibleCents = (snapshot: Snapshot, month: IsoMonth): number => {
  const flexible = includedFlexible(snapshot);
  return spentCents(
    countedSpending(flexible, month, true).filter((t) => isUncategorized(flexible, t)),
  );
};

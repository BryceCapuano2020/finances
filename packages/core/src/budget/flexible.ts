import type { Snapshot } from "../domain.ts";
import { flexibleOnly } from "./calendar.ts";

export const includedFlexible = (snapshot: Snapshot): Snapshot => {
  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  const flexible = flexibleOnly(snapshot);
  return {
    ...flexible,
    transactions: flexible.transactions.filter((t) => !off.has(t.categoryId ?? "")),
  };
};

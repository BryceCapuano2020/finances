import type { IsoMonth, Snapshot } from "../domain.ts";
import { flexibleOnly } from "./calendar.ts";
import { olderKeeping } from "./older-range.ts";
import { countedSpending, isUncategorized, spentCents } from "./spend.ts";

const flexibleCache = new WeakMap<Snapshot, Snapshot>();

// One flexible view per snapshot, so caches keyed on the snapshot carry over.
export const includedFlexible = (snapshot: Snapshot): Snapshot => {
  const known = flexibleCache.get(snapshot);
  if (known) return known;
  const view = deriveIncludedFlexible(snapshot);
  flexibleCache.set(snapshot, view);
  return view;
};

const deriveIncludedFlexible = (snapshot: Snapshot): Snapshot => {
  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  const flexible = flexibleOnly(snapshot);
  return {
    ...flexible,
    ...olderKeeping(flexible, (id) => !off.has(id)),
    transactions: flexible.transactions.filter((t) => !off.has(t.categoryId ?? "")),
  };
};

export const uncategorizedFlexibleCents = (snapshot: Snapshot, month: IsoMonth): number => {
  const flexible = includedFlexible(snapshot);
  return spentCents(
    countedSpending(flexible, month, true).filter((t) => isUncategorized(flexible, t)),
  );
};

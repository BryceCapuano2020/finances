import type { IsoMonth, Snapshot } from "../domain.ts";
import { flexibleOnly } from "./calendar.ts";
import { countedSpending, isUncategorized, spentCents } from "./spend.ts";

const flexibleCache = new WeakMap<Snapshot, Snapshot>();

// One flexible view per snapshot, so caches keyed on the snapshot carry over.
export const includedFlexible = (snapshot: Snapshot): Snapshot => {
  const known = flexibleCache.get(snapshot);
  if (known) return known;
  const view = flexibleOnly(snapshot);
  flexibleCache.set(snapshot, view);
  // A view is already flexible, and counting its rows again would net a bill's payback twice.
  flexibleCache.set(view, view);
  return view;
};

export const uncategorizedFlexibleCents = (snapshot: Snapshot, month: IsoMonth): number => {
  const flexible = includedFlexible(snapshot);
  return spentCents(
    countedSpending(flexible, month, true).filter((t) => isUncategorized(flexible, t)),
  );
};

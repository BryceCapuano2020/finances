import type { IsoMonth, Snapshot } from "../domain.ts";
import { budgetFor } from "./for-month.ts";

export const unplannedFixedIds = (snapshot: Snapshot, month: IsoMonth): Set<string> => {
  const lines = budgetFor(snapshot, month);
  if (lines.length === 0) return new Set();
  const planned = new Set(lines.filter((l) => l.plannedCents > 0).map((l) => l.categoryId));
  return new Set(
    snapshot.categories
      .filter((c) => c.variability === "fixed" && !planned.has(c.id))
      .map((c) => c.id),
  );
};

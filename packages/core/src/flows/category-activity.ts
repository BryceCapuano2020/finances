import { spendingRowsIn } from "../budget/spend.ts";
import type { IsoDate, Snapshot, Transaction } from "../domain.ts";
import { UNCATEGORIZED } from "./cash-flow.ts";
import { currentLinks } from "./replaced.ts";

export const categoryActivity = (
  snapshot: Snapshot,
  categoryId: string,
  from: IsoDate,
  to: IsoDate,
): Transaction[] => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const folded = new Map<string, string[]>();
  for (const link of currentLinks(snapshot)) {
    folded.set(link.chargeId, [...(folded.get(link.chargeId) ?? []), link.paybackId]);
  }
  const known = new Set(snapshot.categories.map((c) => c.id));
  const keyOf = (t: Transaction): string =>
    t.categoryId !== null && known.has(t.categoryId) ? t.categoryId : UNCATEGORIZED;
  return spendingRowsIn(snapshot, from, to)
    .filter((t) => keyOf(t) === categoryId)
    .flatMap((t) =>
      t.splitOf
        ? [t]
        : [...new Set([t.id, ...(folded.get(t.id) ?? [])])].flatMap((id) => byId.get(id) ?? []),
    );
};

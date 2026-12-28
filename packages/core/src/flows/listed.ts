import type { Snapshot, Transaction } from "../domain.ts";
import { postedCopies } from "../sync/pending-copies.ts";
import { perSnapshot } from "./memo.ts";
import { neverPostedIds } from "./never-posted.ts";

const replacedIds = (
  rows: Transaction[],
  unposted: ReadonlySet<string>,
  unmatched: readonly string[] | undefined,
): Set<string> => {
  const matched = rows.filter((t) => !t.pending || !unposted.has(t.id));
  return new Set([...postedCopies(matched, new Set(unmatched)).keys()].map((t) => t.id));
};

const loaded = perSnapshot((snapshot: Snapshot) => ({
  ids: new Set(snapshot.transactions.map((t) => t.id)),
  replaced: replacedIds(snapshot.transactions, neverPostedIds(snapshot), snapshot.older?.unmatched),
}));

export const listedRows = <T extends Transaction>(
  snapshot: Snapshot,
  rows: readonly T[] = snapshot.transactions as T[],
): T[] => {
  const { ids, replaced } = loaded(snapshot);
  const beyond = rows.filter((t) => !ids.has(t.id));
  const hidden = beyond.length
    ? replacedIds(
        [...snapshot.transactions, ...beyond],
        neverPostedIds(snapshot),
        snapshot.older?.unmatched,
      )
    : replaced;
  return rows.filter((t) => !hidden.has(t.id));
};

export const listedCount = (snapshot: Snapshot, ids: readonly string[]): number => {
  const { replaced } = loaded(snapshot);
  return ids.filter((id) => !replaced.has(id)).length;
};

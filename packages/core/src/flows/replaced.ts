import { isExcluded } from "../budget/spend.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { perSnapshot } from "./memo.ts";
import { neverPostedIds } from "./never-posted.ts";
import { postedCopies } from "./pending.ts";

export const replacedRows = perSnapshot((snapshot: Snapshot): Map<Transaction, Transaction> => {
  const unposted = neverPostedIds(snapshot);
  const rows = snapshot.transactions.filter(
    (t) => !t.pending || !(isExcluded(t) || unposted.has(t.id)),
  );
  return postedCopies(rows, new Set(snapshot.older?.unmatched));
});

export const currentLinks = perSnapshot((snapshot: Snapshot): PaybackLink[] => {
  const movedTo = new Map([...replacedRows(snapshot)].map(([from, to]) => [from.id, to.id]));
  return (snapshot.paybackLinks ?? [])
    .filter((l) => l.confirmed)
    .map((l) => ({
      ...l,
      chargeId: movedTo.get(l.chargeId) ?? l.chargeId,
      paybackId: movedTo.get(l.paybackId) ?? l.paybackId,
    }));
});

export const linkedPaybackIds = (snapshot: Snapshot): string[] =>
  [...(snapshot.paybackLinks ?? []), ...currentLinks(snapshot)].map((l) => l.paybackId);

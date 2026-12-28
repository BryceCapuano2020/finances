import { isExcluded } from "../budget/spend.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { postedCopies } from "../sync/pending-copies.ts";
import { perSnapshot } from "./memo.ts";
import { neverPostedIds } from "./never-posted.ts";

export const replacedRows = perSnapshot((snapshot: Snapshot): Map<Transaction, Transaction> => {
  const unposted = neverPostedIds(snapshot);
  const rows = snapshot.transactions.filter(
    (t) => !t.pending || !(isExcluded(t) || unposted.has(t.id)),
  );
  return postedCopies(rows, new Set(snapshot.older?.unmatched));
});

const movedIds = perSnapshot(
  (snapshot: Snapshot) =>
    new Map([...replacedRows(snapshot)].map(([from, to]) => [from.id, to.id])),
);

export const currentRowId = (snapshot: Snapshot, id: string): string =>
  movedIds(snapshot).get(id) ?? id;

export const sameRowIds = (snapshot: Snapshot, id: string): string[] => {
  const current = currentRowId(snapshot, id);
  const copies = [...movedIds(snapshot)].filter(([, to]) => to === current);
  return [current, ...copies.map(([from]) => from)];
};

export interface WaitingCopy {
  from: string;
  to: string;
}

export const waitingCopies = (snapshot: Snapshot, ids: readonly string[]): WaitingCopy[] => {
  const asked = new Set(ids);
  return [...movedIds(snapshot)]
    .filter(([, to]) => asked.has(to))
    .map(([from, to]) => ({ from, to }));
};

export const currentLinks = perSnapshot((snapshot: Snapshot): PaybackLink[] => {
  const movedTo = movedIds(snapshot);
  const confirmed = (snapshot.paybackLinks ?? []).filter((l) => l.confirmed);
  const onPosted = new Set(confirmed.map((l) => l.paybackId).filter((id) => !movedTo.has(id)));
  return confirmed.flatMap((l) => {
    const paybackId = movedTo.get(l.paybackId);
    if (paybackId && onPosted.has(paybackId)) return [];
    const chargeId = movedTo.get(l.chargeId) ?? l.chargeId;
    return [{ ...l, chargeId, paybackId: paybackId ?? l.paybackId }];
  });
});

export const linksOnPosted = (snapshot: Snapshot): Snapshot => {
  const movedTo = movedIds(snapshot);
  const movedLinkIds = (snapshot.paybackLinks ?? [])
    .flatMap((l) => [l.chargeId, l.paybackId])
    .filter((id) => movedTo.has(id));
  return movedLinkIds.length
    ? { ...snapshot, paybackLinks: currentLinks(snapshot), movedLinkIds }
    : snapshot;
};

export const linkedPaybackIds = (snapshot: Snapshot): string[] =>
  [...(snapshot.paybackLinks ?? []), ...currentLinks(snapshot)].map((l) => l.paybackId);

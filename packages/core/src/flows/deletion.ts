import type { Snapshot, Transaction } from "../domain.ts";

type Links = Pick<Snapshot, "transferPairs" | "paybackLinks">;

/** The snapshot as it reads once these rows are deleted: the rows and every link to them go. */
export const withoutTransactions = <S extends Links & { transactions: readonly { id: string }[] }>(
  snapshot: S,
  ids: ReadonlySet<string>,
): S => {
  if (!ids.size) return snapshot;
  return {
    ...snapshot,
    transactions: snapshot.transactions.filter((t) => !ids.has(t.id)),
    transferPairs: snapshot.transferPairs?.filter((p) => !ids.has(p.outId) && !ids.has(p.inId)),
    paybackLinks: snapshot.paybackLinks?.filter(
      (l) => !ids.has(l.chargeId) && !ids.has(l.paybackId),
    ),
  };
};

/** What is deleted along with a row, in words for the panel. A plain row gives none. */
export const deletionEffects = (
  links: Links,
  { id, splits }: Pick<Transaction, "id" | "splits">,
): string[] => {
  const lines = splits?.length ?? 0;
  const paybacks = (links.paybackLinks ?? []).filter(
    (l) => l.chargeId === id || l.paybackId === id,
  ).length;
  const transfer = (links.transferPairs ?? []).some((p) => p.outId === id || p.inId === id);
  return [
    ...(lines ? [`${lines} split lines`] : []),
    ...(paybacks ? [paybacks === 1 ? "Payback link" : `${paybacks} payback links`] : []),
    ...(transfer ? ["Transfer link"] : []),
  ];
};

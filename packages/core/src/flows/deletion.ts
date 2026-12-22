import type { Snapshot, Transaction } from "../domain.ts";

type Links = Pick<Snapshot, "transferPairs" | "paybackLinks">;
type Rows = readonly { id: string }[];

export const withoutTransactions = <S extends Links & { transactions: Rows; evidence?: Rows }>(
  snapshot: S,
  ids: ReadonlySet<string>,
): S => {
  if (!ids.size) return snapshot;
  return {
    ...snapshot,
    transactions: snapshot.transactions.filter((t) => !ids.has(t.id)),
    ...(snapshot.evidence ? { evidence: snapshot.evidence.filter((t) => !ids.has(t.id)) } : {}),
    transferPairs: snapshot.transferPairs?.filter((p) => !ids.has(p.outId) && !ids.has(p.inId)),
    paybackLinks: snapshot.paybackLinks?.filter(
      (l) => !ids.has(l.chargeId) && !ids.has(l.paybackId),
    ),
  };
};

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

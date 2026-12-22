export const editWithEvidence = <
  T extends { id: string },
  S extends { transactions: T[]; evidence?: T[] },
>(
  snapshot: S,
  change: (all: S) => S,
): S => {
  const { evidence } = snapshot;
  if (!evidence?.length) return change(snapshot);
  const held = new Set(evidence.map((t) => t.id));
  const next = change({ ...snapshot, transactions: [...snapshot.transactions, ...evidence] });
  return {
    ...next,
    transactions: next.transactions.filter((t) => !held.has(t.id)),
    evidence: next.transactions.filter((t) => held.has(t.id)),
  };
};

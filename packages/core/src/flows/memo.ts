import type { Snapshot } from "../domain.ts";

const inputsOf = (snapshot: Snapshot): readonly unknown[] => [
  snapshot.transactions.length,
  snapshot.categories,
  snapshot.categories.length,
  snapshot.accounts,
  snapshot.accounts.length,
  snapshot.transferPairs,
  snapshot.rejectedPairIds,
  snapshot.paybackLinks,
  snapshot.movedLinkIds,
  snapshot.older,
  snapshot.unpostedIds,
  snapshot.evidence,
  snapshot.serverJudged,
  snapshot.mergedKeepIds,
  snapshot.rules,
  snapshot.rules?.length,
];

export const perSnapshot = <T extends object>(
  compute: (snapshot: Snapshot) => T,
): ((snapshot: Snapshot) => T) => {
  const cache = new WeakMap<object, { inputs: readonly unknown[]; value: T }>();
  return (snapshot) => {
    const inputs = inputsOf(snapshot);
    const hit = cache.get(snapshot.transactions);
    if (hit?.inputs.every((input, i) => input === inputs[i])) return hit.value;
    const value = Object.freeze(compute(snapshot));
    cache.set(snapshot.transactions, { inputs, value });
    return value;
  };
};

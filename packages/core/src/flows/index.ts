import type { Snapshot, Transaction } from "../domain.ts";

export const netTransactions = (snapshot: Snapshot): Transaction[] => {
  const transfers = new Set(
    snapshot.categories.filter((c) => c.kind === "transfer").map((c) => c.id),
  );
  return snapshot.transactions.filter((t) => !t.categoryId || !transfers.has(t.categoryId));
};

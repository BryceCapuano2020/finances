import type { IsoDate, Snapshot, Transaction } from "@finances/core";

export const incomeActivity = <
  T extends Pick<Transaction, "pending" | "date" | "amountCents" | "categoryId">,
>(
  snapshot: { transactions: T[]; categories: Snapshot["categories"] },
  nodeId: string,
  from: IsoDate,
  to: IsoDate,
): T[] => {
  const id = nodeId.replace(/^inc:/, "");
  const known = new Set(snapshot.categories.map((c) => c.id));
  return snapshot.transactions.filter(
    (t) =>
      !t.pending &&
      t.date >= from &&
      t.date <= to &&
      t.amountCents > 0 &&
      (known.has(t.categoryId ?? "") ? t.categoryId === id : id === "Uncategorized"),
  );
};

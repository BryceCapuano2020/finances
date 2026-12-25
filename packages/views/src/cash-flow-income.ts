import { countedTransactions, type IsoDate, type Snapshot, type Transaction } from "@finances/core";

export const incomeActivity = <T extends Pick<Transaction, "id" | "amountCents">>(
  snapshot: Omit<Snapshot, "transactions"> & { transactions: T[] },
  nodeId: string,
  from: IsoDate,
  to: IsoDate,
): T[] => {
  const id = nodeId.replace(/^inc:/, "");
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  return countedTransactions(snapshot as unknown as Snapshot).flatMap((line) => {
    const row = byId.get(line.splitOf ?? line.id);
    const listed =
      line.date >= from &&
      line.date <= to &&
      (kinds.has(line.categoryId ?? "") ? line.categoryId === id : id === "Uncategorized") &&
      (line.amountCents > 0 || kinds.get(line.categoryId ?? "") === "income");
    return row && listed ? [{ ...row, id: line.id, amountCents: line.amountCents }] : [];
  });
};

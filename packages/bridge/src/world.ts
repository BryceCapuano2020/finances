import { editWithEvidence, type Snapshot, type Transaction } from "@finances/core";

export interface World {
  snapshot: Snapshot;
  older: Transaction[];
}

export type Apply = (snapshot: Snapshot) => Snapshot;

export const applied = ({ snapshot, older }: World, apply: Apply): World => ({
  snapshot: apply(snapshot),
  older: older.length ? apply({ ...snapshot, transactions: older }).transactions : older,
});

export const mapRows =
  (change: (t: Transaction) => Transaction): Apply =>
  (snapshot) =>
    editWithEvidence(snapshot, (all) => ({ ...all, transactions: all.transactions.map(change) }));

export const findRow = ({ snapshot, older }: World, id: string): Transaction => {
  const row =
    snapshot.transactions.find((t) => t.id === id) ??
    snapshot.evidence?.find((t) => t.id === id) ??
    older.find((t) => t.id === id);
  if (!row) throw new Error("Transaction not found");
  return row;
};

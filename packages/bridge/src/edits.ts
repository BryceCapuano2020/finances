import { editWithEvidence, type Snapshot } from "@finances/core";

export interface Reviewed {
  id: string;
  reviewed: boolean;
}

export const withReviewed = (snapshot: Snapshot, { id, reviewed }: Reviewed): Snapshot =>
  editWithEvidence(snapshot, (all) => ({
    ...all,
    transactions: all.transactions.map((t) => (t.id === id ? { ...t, reviewed } : t)),
  }));

export const findRow = (snapshot: Snapshot, id: string) =>
  snapshot.transactions.find((t) => t.id === id) ?? snapshot.evidence?.find((t) => t.id === id);

export const reviewRequest = ({ id, reviewed }: Reviewed) => ({
  label: reviewed ? "Marked reviewed" : "Marked unreviewed",
  request: { method: "PATCH", path: `api/transactions/${id}`, body: JSON.stringify({ reviewed }) },
});

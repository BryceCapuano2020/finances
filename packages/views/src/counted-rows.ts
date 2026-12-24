import { countedByParent, type IsoMonth, type Snapshot } from "@finances/core";

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Snapshot["transactions"] => {
  const counted = countedByParent(snapshot, [month]);
  return snapshot.transactions.filter((t) => counted.has(t.id));
};

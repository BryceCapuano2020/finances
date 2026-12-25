import { type ChangeBatch, type ChangeRow, WHOLE_RECORD } from "./types.ts";

export interface LaterChange {
  batch: ChangeBatch;
  row: ChangeRow;
}

const overlaps = (a: ChangeRow, b: ChangeRow): boolean =>
  a.entity === b.entity &&
  a.entityId === b.entityId &&
  (a.field === b.field || a.field === WHOLE_RECORD || b.field === WHOLE_RECORD);

export const laterChange = (undone: ChangeBatch[], batches: ChangeBatch[]): LaterChange | null => {
  const own = new Set(undone.map((b) => b.id));
  const rows = undone.flatMap((b) => b.rows);
  for (const batch of batches) {
    if (own.has(batch.id)) return null;
    if (batch.undoneBy || batch.undoes) continue;
    const row = batch.rows.find((r) => rows.some((mine) => overlaps(mine, r)));
    if (row) return { batch, row };
  }
  return null;
};

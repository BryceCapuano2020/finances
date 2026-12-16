import type { ChangeBatch, ChangeEntity } from "./types.ts";

// Goals were scrapped on 2026-12-15. Their old change rows still render, as text.
const RETIRED: ChangeEntity[] = ["goal"];

export const isUndoable = (batch: ChangeBatch): boolean =>
  !batch.counts && !(batch.rows.length > 0 && batch.rows.every((r) => RETIRED.includes(r.entity)));

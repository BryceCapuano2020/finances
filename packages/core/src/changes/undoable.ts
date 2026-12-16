import type { ChangeBatch, ChangeEntity } from "./types.ts";

const LIVE: ChangeEntity[] = [
  "transaction",
  "category",
  "rule",
  "budget_line",
  "account",
  "setting",
  "connection",
];

export const isUndoable = (batch: ChangeBatch): boolean =>
  !batch.counts && !(batch.rows.length > 0 && batch.rows.every((r) => !LIVE.includes(r.entity)));

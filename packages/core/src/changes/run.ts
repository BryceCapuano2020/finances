import type { ChangeBatch } from "./types.ts";
import { isUndoable } from "./undoable.ts";

export interface RunSummary {
  changeCount: number;
  rowsChanged: number;
  undone: boolean;
}

export const sessionPending = (batches: ChangeBatch[]): ChangeBatch[] =>
  batches.filter((b) => !b.undoes && b.undoneBy === undefined && isUndoable(b));

export const runSummary = (batches: ChangeBatch[]): RunSummary => {
  const writes = batches.filter((b) => !b.undoes);
  const records = new Set(writes.flatMap((b) => b.rows.map((r) => `${r.entity}:${r.entityId}`)));
  return {
    changeCount: writes.length,
    rowsChanged: records.size,
    undone: batches.length > 0 && sessionPending(batches).length === 0,
  };
};

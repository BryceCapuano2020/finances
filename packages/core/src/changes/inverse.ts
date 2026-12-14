import type { ChangeBatch, ChangeRow } from "./types.ts";

export const inverseRows = (batch: ChangeBatch): ChangeRow[] =>
  [...batch.rows].reverse().map((row) => ({ ...row, before: row.after, after: row.before }));

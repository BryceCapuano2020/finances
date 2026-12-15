import type { ChangeBatch, ChangeRow, ObjectRef } from "./types.ts";

const touches = (row: ChangeRow, { kind, id }: ObjectRef): boolean =>
  kind === "merchant"
    ? row.entity === "transaction" && row.label === id
    : row.entity === kind && row.entityId === id;

export const objectRows = (batch: ChangeBatch, ref: ObjectRef): ChangeRow[] =>
  batch.rows.filter((row) => touches(row, ref));

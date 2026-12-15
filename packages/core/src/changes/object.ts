import type { ChangeBatch, ChangeRow, ObjectRef } from "./types.ts";

const touches = (row: ChangeRow, { kind, id }: ObjectRef): boolean => {
  if (kind === "merchant") return row.entity === "transaction" && row.label === id;
  if (kind === "category" && row.entity === "budget_line") return row.entityId.split("|")[1] === id;
  return row.entity === kind && row.entityId === id;
};

export const objectRows = (batch: ChangeBatch, ref: ObjectRef): ChangeRow[] =>
  batch.rows.filter((row) => touches(row, ref));

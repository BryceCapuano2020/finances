import { createdLinkRows, isLinkRow } from "./link.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

export const rowAmountCents = (row: ChangeRow): number | undefined =>
  row.entity === "transfer_link" && row.amountCents !== undefined
    ? -Math.abs(row.amountCents)
    : row.amountCents;

export const movedCents = (batch: ChangeBatch): number | null => {
  const amounts = new Map<string, number>();
  const created = new Set(createdLinkRows(batch.rows));
  const counted =
    created.size > 0 ? batch.rows.filter((r) => !isLinkRow(r) || created.has(r)) : batch.rows;
  for (const row of counted)
    if (rowAmountCents(row) !== undefined) amounts.set(row.entityId, rowAmountCents(row) as number);
  const values = [...amounts.values()];
  if (values.length === 0) return null;
  if (values.length === 1) return values[0] ?? null;
  const size = values.reduce((sum, v) => sum + Math.abs(v), 0);
  return values.every((v) => v > 0) ? size : -size;
};

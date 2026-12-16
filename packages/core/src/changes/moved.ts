import { createdLinkRows, isLinkRow } from "./link.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

export type AmountTone = "neutral" | "in" | "out";

export const rowAmountCents = (row: ChangeRow): number | undefined =>
  row.entity === "transfer_link" && row.amountCents !== undefined
    ? Math.abs(row.amountCents)
    : row.amountCents;

export const rowTone = (row: ChangeRow): AmountTone | null => {
  const cents = rowAmountCents(row);
  if (cents === undefined) return null;
  if (row.entity === "transfer_link") return "neutral";
  return cents > 0 ? "in" : "out";
};

const countedRows = (batch: ChangeBatch): ChangeRow[] => {
  const created = new Set(createdLinkRows(batch.rows));
  const rows =
    created.size > 0 ? batch.rows.filter((r) => !isLinkRow(r) || created.has(r)) : batch.rows;
  const latest = new Map<string, ChangeRow>();
  for (const row of rows) if (rowAmountCents(row) !== undefined) latest.set(row.entityId, row);
  return [...latest.values()];
};

export const movedCents = (batch: ChangeBatch): number | null => {
  const values = countedRows(batch).map((r) => rowAmountCents(r) as number);
  if (values.length === 0) return null;
  if (values.length === 1) return values[0] ?? null;
  const size = values.reduce((sum, v) => sum + Math.abs(v), 0);
  return values.every((v) => v > 0) ? size : -size;
};

export const movedTone = (batch: ChangeBatch): AmountTone | null => {
  const rows = countedRows(batch);
  const cents = movedCents(batch);
  if (cents === null) return null;
  if (rows.every((r) => r.entity === "transfer_link")) return "neutral";
  return cents > 0 ? "in" : "out";
};

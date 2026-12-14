import type { ChangeBatch } from "./types.ts";

export const movedCents = (batch: ChangeBatch): number | null => {
  const amounts = new Map<string, number>();
  for (const row of batch.rows)
    if (row.amountCents !== undefined) amounts.set(row.entityId, row.amountCents);
  const values = [...amounts.values()];
  if (values.length === 0) return null;
  if (values.length === 1) return values[0] ?? null;
  const size = values.reduce((sum, v) => sum + Math.abs(v), 0);
  return values.every((v) => v > 0) ? size : -size;
};

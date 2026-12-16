import type { ChangeRecord } from "../changes/types.ts";
import type { Op } from "../commands/types.ts";
import type { Cents, SplitLine } from "../domain.ts";
import { rescaleLines } from "./index.ts";

export interface AdjustedSplit {
  split: ChangeRecord | null;
  override: ChangeRecord | null;
}

const backToReview = (
  override: ChangeRecord | null,
  row: ChangeRecord | null,
  now: string,
): ChangeRecord | null => {
  if (override) return { ...override, reviewed: 0, updated_at: now };
  if (row?.reviewed !== 1) return null;
  return {
    category_id: row.category_id ?? null,
    category_override: 0,
    notes: null,
    reviewed: 0,
    count_as_spending: null,
    merchant: null,
    date: null,
    updated_at: now,
  };
};

export const adjustSplit = (
  split: ChangeRecord | null,
  override: ChangeRecord | null,
  row: ChangeRecord | null,
  oldCents: Cents,
  newCents: Cents,
  now: string,
): AdjustedSplit => {
  if (!split || oldCents === newCents) return { split, override: null };
  const lines = rescaleLines(
    oldCents,
    newCents,
    JSON.parse(String(split.lines_json)) as SplitLine[],
  );
  return lines
    ? { split: { ...split, lines_json: JSON.stringify(lines) }, override: null }
    : { split: null, override: backToReview(override, row, now) };
};

export const adjustOps = (
  id: string,
  before: ChangeRecord | null,
  adjusted: AdjustedSplit,
): Op[] => {
  const key = { transaction_id: id };
  const ops: Op[] = [];
  if (adjusted.split?.lines_json !== before?.lines_json)
    ops.push(
      adjusted.split
        ? {
            kind: "upsert",
            table: "transaction_splits",
            key,
            values: { lines_json: adjusted.split.lines_json ?? null },
          }
        : { kind: "delete", table: "transaction_splits", key },
    );
  if (adjusted.override) {
    const { transaction_id: _, ...values } = adjusted.override;
    ops.push({ kind: "upsert", table: "transaction_overrides", key, values });
  }
  return ops;
};

import type { ChangeRecord, JsonValue } from "../changes/types.ts";
import type { Op } from "../commands/types.ts";
import type { WaitingCopy } from "../flows/replaced.ts";
import { shortMessage } from "../short-message.ts";
import { dropState, type RowState, type Steps, without } from "./carry.ts";
import { type MergeConflict, mergeFields, type OnConflict } from "./merge-fields.ts";
import { type LinkRow, relinkMerged } from "./merge-links.ts";
import { isBankId, removedByHand } from "./tombstone.ts";
import { FLAGS_TABLE, MERGED_TABLE, UNMATCHED } from "./types.ts";

export { type MergeConflict, type OnConflict, OVERRIDE_COLUMNS } from "./merge-fields.ts";
export type { LinkRow } from "./merge-links.ts";

export interface MergePair {
  keep_id: string;
  remove_id: string;
}

export interface MergeResult {
  keep_id: string;
  removed_id: string;
  carried: string[];
  conflicts: MergeConflict[];
}

export type MergeFailure = { code: "not_found" | "amount_mismatch"; message: string };

const failure = (code: MergeFailure["code"], message: string): MergeFailure => ({
  code,
  message: shortMessage(message),
});

export const checkPairs = (pairs: MergePair[], states: Map<string, RowState>) => {
  const missing = pairs
    .flatMap((p) => [p.keep_id, p.remove_id])
    .filter((id) => !states.get(id)?.row);
  if (missing.length) return failure("not_found", `transactions not found: ${missing.join(", ")}`);
  const off = pairs.find(
    (p) => states.get(p.keep_id)?.row?.amount_cents !== states.get(p.remove_id)?.row?.amount_cents,
  );
  return off
    ? failure("amount_mismatch", `${off.keep_id} and ${off.remove_id} have different amounts`)
    : null;
};

const carryRow = (
  pair: MergePair,
  keep: RowState,
  gone: RowState,
  onConflict: OnConflict,
  now: string,
  steps: Steps,
): MergeResult => {
  const { override, row, carried, conflicts } = mergeFields(keep, gone, onConflict);
  if (Object.keys(row).length)
    steps.attach.push({
      kind: "update",
      table: "transactions",
      key: { id: pair.keep_id },
      values: row,
    });
  if (Object.keys(override).length)
    steps.attach.push({
      kind: "upsert",
      table: "transaction_overrides",
      key: { transaction_id: pair.keep_id },
      values: { ...override, updated_at: now },
    });
  const tags = [...new Set([...keep.tags, ...gone.tags])].sort();
  if (tags.length > keep.tags.length) {
    steps.attach.push({
      kind: "upsert",
      table: "transaction_tags",
      key: { transaction_id: pair.keep_id },
      values: { tag_ids: tags as JsonValue },
    });
    carried.push("tags");
  }
  if (keep.flag?.reason === UNMATCHED)
    steps.detach.push({
      kind: "delete",
      table: FLAGS_TABLE,
      key: { transaction_id: pair.keep_id },
    });
  if (gone.split && keep.split)
    conflicts.push({ field: "split", kept: pair.keep_id, removed: pair.remove_id });
  else if (gone.split) {
    steps.attach.push({
      kind: "upsert",
      table: "transaction_splits",
      key: { transaction_id: pair.keep_id },
      values: without(gone.split, "transaction_id"),
    });
    carried.push("split");
  }
  return { keep_id: pair.keep_id, removed_id: pair.remove_id, carried, conflicts };
};

const mergedImport = (pair: MergePair, gone: RowState): Op => ({
  kind: "upsert",
  table: MERGED_TABLE,
  key: { transaction_id: pair.remove_id },
  values: {
    account_id: String(gone.row?.account_id),
    kept_id: pair.keep_id,
    date: String(gone.row?.date),
  },
});

export const mergePairs = (
  pairs: MergePair[],
  states: Map<string, RowState>,
  links: LinkRow[],
  onConflict: OnConflict,
  now: string,
  steps: Steps,
  waiting: WaitingCopy[] = [],
): MergeResult[] => {
  const results = pairs.map((pair) =>
    carryRow(
      pair,
      states.get(pair.keep_id) as RowState,
      states.get(pair.remove_id) as RowState,
      onConflict,
      now,
      steps,
    ),
  );
  const renamed = new Map(pairs.map((p) => [p.remove_id, p.keep_id]));
  const touched = new Set(pairs.flatMap((p) => [p.keep_id, p.remove_id]));
  for (const { from, to } of waiting)
    if (touched.has(to) && !renamed.has(from)) renamed.set(from, renamed.get(to) ?? to);
  relinkMerged(renamed, links, new Map(results.map((r) => [r.removed_id, r])), steps);
  for (const pair of pairs) {
    const gone = states.get(pair.remove_id) as RowState;
    steps.attach.push(removedByHand(gone.row as ChangeRecord));
    if (!isBankId(pair.remove_id)) steps.attach.push(mergedImport(pair, gone));
    dropState(gone, steps);
  }
  return results;
};

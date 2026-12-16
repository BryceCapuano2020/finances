import type { ChangeRecord, JsonValue } from "../changes/types.ts";
import { dropState, type RowState, type Steps, without } from "./carry.ts";
import { writeTombstone } from "./tombstone.ts";
import { FLAGS_TABLE, UNMATCHED } from "./types.ts";

export interface MergePair {
  keep_id: string;
  remove_id: string;
}

export type OnConflict = "keep" | "removed";

export interface MergeResult {
  keep_id: string;
  removed_id: string;
  carried: string[];
  conflict?: { field: string; kept: string; removed: string };
}

export type MergeFailure = { code: "not_found" | "amount_mismatch"; message: string };

export type LinkRow = { table: "transfer_pairs" | "payback_links"; row: ChangeRecord };

const ENDS = {
  transfer_pairs: ["out_id", "in_id"],
  payback_links: ["charge_id", "payback_id"],
} as const;
const CARRY_NAME = { transfer_pairs: "transfer", payback_links: "payback" } as const;

const handCategory = (s: RowState) =>
  s.override?.category_override === 1 && typeof s.override.category_id === "string"
    ? s.override.category_id
    : null;

const categoryOf = (s: RowState) =>
  handCategory(s) ?? (typeof s.row?.category_id === "string" ? s.row.category_id : null);

const unedited = (s: RowState) => {
  const merchant = String(s.row?.merchant ?? "")
    .trim()
    .toLowerCase();
  return (
    !merchant ||
    merchant ===
      String(s.row?.raw_description ?? "")
        .trim()
        .toLowerCase()
  );
};

const notesOf = (s: RowState) => String(s.override?.notes ?? s.row?.notes ?? "");

const reviewedOf = (s: RowState) => (s.override?.reviewed ?? s.row?.reviewed ?? 0) === 1;

const failure = (code: MergeFailure["code"], message: string): MergeFailure => ({ code, message });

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
  const carried: string[] = [];
  const override: ChangeRecord = {};
  const [kept, removed, wanted] = [handCategory(keep), handCategory(gone), categoryOf(gone)];
  const result: MergeResult = { keep_id: pair.keep_id, removed_id: pair.remove_id, carried };
  if (kept && removed && removed !== kept) {
    result.conflict = { field: "category", kept, removed };
    if (onConflict === "removed") {
      override.category_id = removed;
      override.category_override = 1;
      carried.push("category");
    }
  } else if (!kept && wanted && wanted !== categoryOf(keep)) {
    if (removed) {
      override.category_id = removed;
      override.category_override = 1;
    } else
      steps.attach.push({
        kind: "update",
        table: "transactions",
        key: { id: pair.keep_id },
        values: { category_id: wanted },
      });
    carried.push("category");
  }
  const merchant = String(gone.row?.merchant ?? "");
  if (merchant && unedited(keep) && merchant !== keep.row?.merchant) {
    steps.attach.push({
      kind: "update",
      table: "transactions",
      key: { id: pair.keep_id },
      values: { merchant },
    });
    carried.push("merchant");
  }
  const [keptNotes, removedNotes] = [notesOf(keep), notesOf(gone)];
  if (removedNotes && removedNotes !== keptNotes) {
    override.notes = keptNotes ? `${keptNotes}; ${removedNotes}` : removedNotes;
    carried.push("notes");
  }
  if (reviewedOf(gone) && !reviewedOf(keep)) {
    override.reviewed = 1;
    carried.push("reviewed");
  }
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
    result.conflict ??= { field: "split", kept: pair.keep_id, removed: pair.remove_id };
  else if (gone.split) {
    steps.attach.push({
      kind: "upsert",
      table: "transaction_splits",
      key: { transaction_id: pair.keep_id },
      values: without(gone.split, "transaction_id"),
    });
    carried.push("split");
  }
  return result;
};

const relinkMerged = (
  pairs: MergePair[],
  links: LinkRow[],
  results: Map<string, MergeResult>,
  steps: Steps,
) => {
  const renamed = new Map(pairs.map((p) => [p.remove_id, p.keep_id]));
  const endsOf = (l: LinkRow) => ENDS[l.table].map((e) => String(l.row[e]));
  const next = (l: LinkRow) => endsOf(l).map((id) => renamed.get(id) ?? id);
  const taken = new Set(
    links
      .filter((l) => endsOf(l).every((id) => !renamed.has(id)))
      .map((l) => `${l.table}|${endsOf(l)}`),
  );
  for (const link of links) {
    const [from, to] = [endsOf(link), next(link)];
    if (from.every((id, i) => id === to[i])) continue;
    const key = { id: String(link.row.id) };
    const signature = `${link.table}|${to}`;
    if (to[0] === to[1] || taken.has(signature)) {
      steps.relink.push({ kind: "delete", table: link.table, key });
      continue;
    }
    taken.add(signature);
    const values = Object.fromEntries(ENDS[link.table].map((e, i) => [e, to[i] as string]));
    steps.relink.push({ kind: "update", table: link.table, key, values });
    const result = results.get(from.find((id) => renamed.has(id)) as string);
    const name = CARRY_NAME[link.table];
    if (result && !result.carried.includes(name)) result.carried.push(name);
  }
};

export const mergePairs = (
  pairs: MergePair[],
  states: Map<string, RowState>,
  links: LinkRow[],
  onConflict: OnConflict,
  now: string,
  steps: Steps,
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
  relinkMerged(pairs, links, new Map(results.map((r) => [r.removed_id, r])), steps);
  for (const pair of pairs) {
    const gone = states.get(pair.remove_id) as RowState;
    steps.attach.push(...writeTombstone(pair.remove_id, String(gone.row?.account_id)));
    dropState(gone, steps);
  }
  return results;
};

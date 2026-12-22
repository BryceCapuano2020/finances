import type { ChangeRecord, JsonValue } from "../changes/types.ts";
import type { RowState } from "./carry.ts";

export const OVERRIDE_COLUMNS = [
  "transaction_id",
  "category_id",
  "category_override",
  "notes",
  "reviewed",
  "count_as_spending",
  "merchant",
  "date",
  "updated_at",
] as const;

export type OnConflict = "keep" | "removed";

export interface MergeConflict {
  field: string;
  kept: string;
  removed: string;
}

export interface FieldMerge {
  override: ChangeRecord;
  row: ChangeRecord;
  carried: string[];
  conflicts: MergeConflict[];
}

const edit = (s: RowState, column: string): JsonValue | undefined =>
  s.override?.[column] ?? undefined;

const handCategory = (s: RowState) =>
  s.override?.category_override === 1
    ? ((s.override.category_id ?? null) as string | null)
    : undefined;

const syncedCategory = (s: RowState) =>
  typeof s.row?.category_id === "string" ? s.row.category_id : null;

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

const reviewedOf = (s: RowState) => ((edit(s, "reviewed") ?? s.row?.reviewed) === 1 ? 1 : 0);

const clash = (out: FieldMerge, field: string, kept: unknown, removed: unknown) => {
  out.conflicts.push({ field, kept: String(kept ?? "none"), removed: String(removed ?? "none") });
};

const carry = (out: FieldMerge, field: string) => {
  if (!out.carried.includes(field)) out.carried.push(field);
};

const category = (keep: RowState, gone: RowState, onConflict: OnConflict, out: FieldMerge) => {
  const [mine, theirs] = [handCategory(keep), handCategory(gone)];
  const hand = (id: string | null) => {
    Object.assign(out.override, { category_id: id, category_override: 1 });
    carry(out, "category");
  };
  if (mine !== undefined) {
    if (theirs === undefined || theirs === mine) return;
    clash(out, "category", mine, theirs);
    if (onConflict === "removed") hand(theirs);
    return;
  }
  if (theirs !== undefined) return hand(theirs);
  const wanted = syncedCategory(gone);
  if (!wanted || wanted === syncedCategory(keep)) return;
  out.row.category_id = wanted;
  carry(out, "category");
};

const owned = (
  column: "merchant" | "date" | "count_as_spending",
  keep: RowState,
  gone: RowState,
  out: FieldMerge,
) => {
  const [mine, theirs] = [edit(keep, column), edit(gone, column)];
  if (theirs === undefined) return;
  if (mine === undefined) {
    out.override[column] = theirs;
    carry(out, column);
  } else if (mine !== theirs) clash(out, column, mine, theirs);
};

const merchant = (keep: RowState, gone: RowState, out: FieldMerge) => {
  const synced = String(gone.row?.merchant ?? "");
  if (
    synced &&
    edit(keep, "merchant") === undefined &&
    unedited(keep) &&
    synced !== keep.row?.merchant
  ) {
    out.row.merchant = synced;
    carry(out, "merchant");
  }
  owned("merchant", keep, gone, out);
};

const notes = (keep: RowState, gone: RowState, out: FieldMerge) => {
  const [mine, theirs] = [notesOf(keep), notesOf(gone)];
  const cleared =
    (edit(keep, "notes") === "" && theirs !== "") || (edit(gone, "notes") === "" && mine !== "");
  if (cleared) return clash(out, "notes", mine, theirs);
  if (!theirs || theirs === mine) return;
  out.override.notes = mine ? `${mine}; ${theirs}` : theirs;
  carry(out, "notes");
};

const reviewed = (keep: RowState, gone: RowState, out: FieldMerge) => {
  const [mine, theirs] = [edit(keep, "reviewed"), edit(gone, "reviewed")];
  if (mine !== undefined) {
    if (theirs !== undefined && theirs !== mine) clash(out, "reviewed", mine, theirs);
    return;
  }
  const next = theirs ?? (reviewedOf(gone) || undefined);
  if (next === undefined) return;
  if (theirs === undefined && reviewedOf(keep)) return;
  out.override.reviewed = next;
  if (next !== reviewedOf(keep)) carry(out, "reviewed");
};

export const mergeFields = (keep: RowState, gone: RowState, onConflict: OnConflict): FieldMerge => {
  const out: FieldMerge = { override: {}, row: {}, carried: [], conflicts: [] };
  category(keep, gone, onConflict, out);
  merchant(keep, gone, out);
  owned("date", keep, gone, out);
  notes(keep, gone, out);
  reviewed(keep, gone, out);
  owned("count_as_spending", keep, gone, out);
  return out;
};

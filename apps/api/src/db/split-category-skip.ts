import type { Transaction } from "@finances/core";

interface Reader {
  transactionById(id: string): Promise<Transaction | null>;
}

interface Edit {
  ids?: string[];
  set?: Record<string, unknown>;
  addTags?: string[];
  removeTags?: string[];
  account?: string;
  updates?: { id: string; set?: Record<string, unknown> }[];
  [key: string]: unknown;
}

export interface SplitSkip {
  id: string;
  merchant: string;
}

const hasCategory = (set?: Record<string, unknown>) => set !== undefined && "categoryId" in set;

const withoutCategory = (set: Record<string, unknown> = {}) => {
  const { categoryId: _, ...rest } = set;
  return rest;
};

export const skipSplitCategories = async <E extends object>(
  ledger: Reader,
  given: E,
): Promise<{ edit: E | null; skipped: SplitSkip[] }> => {
  const edit = given as Edit;
  const rows = edit.updates ?? (edit.ids ?? []).map((id) => ({ id, set: edit.set }));
  const wanted = rows.filter((r) => hasCategory(r.set));
  if (!wanted.length) return { edit: given, skipped: [] };
  const found = await Promise.all(wanted.map((r) => ledger.transactionById(r.id)));
  const skipped = found.flatMap((t) => (t?.splits ? [{ id: t.id, merchant: t.merchant }] : []));
  if (!skipped.length) return { edit: given, skipped };
  const skippedIds = new Set(skipped.map((s) => s.id));
  const { ids: _ids, set: _set, addTags, removeTags, account, ...rest } = edit;
  const extras = {
    ...(addTags ? { addTags } : {}),
    ...(removeTags ? { removeTags } : {}),
    ...(account ? { account } : {}),
  };
  const updates = rows.flatMap((r) => {
    const own = "addTags" in r || "removeTags" in r || "account" in r;
    const carried = edit.updates ? r : { ...r, ...extras };
    if (!skippedIds.has(r.id)) return [carried];
    const set = withoutCategory(r.set);
    const keepsSomething =
      Object.keys(set).length > 0 || own || (!edit.updates && Object.keys(extras).length > 0);
    return keepsSomething ? [{ ...carried, set }] : [];
  });
  if (!updates.length) return { edit: null, skipped };
  return {
    edit: { ...rest, ids: updates.map((u) => u.id), set: {}, updates } as unknown as E,
    skipped,
  };
};

export const skippedNote = (skipped: SplitSkip[]) =>
  `Skipped ${skipped.length} split transaction${skipped.length === 1 ? "" : "s"} (${skipped
    .map((s) => s.merchant)
    .join(", ")}): set the category on its lines`;

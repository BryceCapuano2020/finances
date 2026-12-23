import { isSplit, shortMessage, type Transaction } from "@finances/core";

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

const extrasOf = (row: object) => {
  const r = row as { addTags?: unknown; removeTags?: unknown; account?: unknown };
  return {
    ...(Array.isArray(r.addTags) && r.addTags.length ? { addTags: r.addTags } : {}),
    ...(Array.isArray(r.removeTags) && r.removeTags.length ? { removeTags: r.removeTags } : {}),
    ...(r.account ? { account: r.account } : {}),
  };
};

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
  // A bad id is left for the command to refuse, not bound to a query.
  const wanted = rows.filter((r) => typeof r.id === "string" && hasCategory(r.set));
  if (!wanted.length) return { edit: given, skipped: [] };
  const found = await Promise.all(wanted.map((r) => ledger.transactionById(r.id)));
  const skipped = found.flatMap((t) =>
    t && isSplit(t) ? [{ id: t.id, merchant: t.merchant }] : [],
  );
  if (!skipped.length) return { edit: given, skipped };
  const skippedIds = new Set(skipped.map((s) => s.id));
  const { ids: _ids, set: _set, addTags, removeTags, account, ...rest } = edit;
  const extras = extrasOf({ addTags, removeTags, account });
  const updates = rows.flatMap((r) => {
    const own = Object.keys(extrasOf(r)).length > 0;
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

export const skippedNote = (skipped: SplitSkip[]) => {
  // The list is cut on its own, so the instruction after it always survives.
  const merchants = shortMessage(skipped.map((s) => s.merchant).join(", "), 100);
  return `Skipped ${skipped.length} split transaction${skipped.length === 1 ? "" : "s"} (${merchants}): set the category on its lines`;
};

import { isSplit } from "@finances/core";
import type { ListEdit } from "./listEdits.ts";
import type { Transaction } from "./merchant.ts";
import { categoryUndo, type TxPatch } from "./transactionPatch.ts";

export type BulkChange = { categoryId: string } | { tagId: string } | { reviewed: true };

const forwardOf = (t: Transaction, change: BulkChange): ListEdit["patch"] => {
  if ("tagId" in change)
    return { tagIds: [...new Set([...(t.tagIds ?? []), change.tagId])].sort() };
  return "reviewed" in change ? change : { ...change, categoryFromUser: true };
};

const backOf = (t: Transaction, change: BulkChange): TxPatch | { tagIds: string[] } => {
  if ("tagId" in change) return { tagIds: t.tagIds ?? [] };
  return "reviewed" in change ? { reviewed: t.reviewed } : categoryUndo(t);
};

export const bulkEdits = (rows: Transaction[], change: BulkChange) => {
  const changed = "categoryId" in change ? rows.filter((t) => !isSplit(t)) : rows;
  const ids = rows.map((t) => t.id);
  return {
    ids,
    body:
      "tagId" in change ? { ids, set: {}, addTags: [change.tagId] } : { ids, set: { ...change } },
    forward: changed.map((t): ListEdit => ({ id: t.id, patch: forwardOf(t, change) })),
    back: changed.map((t): ListEdit => ({ id: t.id, patch: backOf(t, change) })),
  };
};

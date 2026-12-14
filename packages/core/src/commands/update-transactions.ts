import type { ChangeRecord } from "../changes/types.ts";
import { transactionObject } from "../objects/transaction.ts";
import { validatePatch } from "../objects/validate.ts";
import type { Command, Op } from "./types.ts";
import { type TransactionPatch, updateTransaction } from "./update-transaction.ts";

export const MAX_ROWS_PER_CALL = 500;

export const missingTransactions = (ids: string[]) => ({
  ok: false as const,
  code: "not_found" as const,
  message: `transactions not found: ${ids.join(", ")}`,
});

export interface TransactionsEdit {
  ids: string[];
  set: TransactionPatch;
  addTags?: string[];
  removeTags?: string[];
}

const isIds = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((id) => typeof id === "string" && id !== "");

const isTags = (v: unknown): v is string[] | undefined =>
  v === undefined || (Array.isArray(v) && v.every((id) => typeof id === "string" && id !== ""));

const tagged = (edit: TransactionsEdit) =>
  edit.addTags !== undefined || edit.removeTags !== undefined;

const nextTags = (
  current: ChangeRecord | null,
  { addTags = [], removeTags = [] }: TransactionsEdit,
) => {
  const kept = ((current?.tag_ids ?? []) as string[]).filter((t) => !removeTags.includes(t));
  return [...new Set([...kept, ...addTags])].sort();
};

export const updateTransactions: Command<TransactionsEdit> = {
  name: "update_transactions",
  object: "transaction",
  destructive: false,

  parse(raw) {
    const { ids, set, addTags, removeTags } = (
      typeof raw === "object" && raw !== null ? raw : {}
    ) as Record<string, unknown>;
    if (!isIds(ids)) return { ok: false, error: "ids must list transaction ids" };
    if (!isTags(addTags) || !isTags(removeTags))
      return { ok: false, error: "addTags and removeTags must list tag ids" };
    const unique = [...new Set(ids)];
    if (unique.length > MAX_ROWS_PER_CALL)
      return { ok: false, error: `at most ${MAX_ROWS_PER_CALL} transactions a call` };
    const tags = { ...(addTags ? { addTags } : {}), ...(removeTags ? { removeTags } : {}) };
    const empty = typeof set === "object" && set !== null && !Object.keys(set).length;
    if (empty && Object.keys(tags).length)
      return { ok: true, value: { ids: unique, set: {}, ...tags } };
    const checked = validatePatch(transactionObject, set);
    return checked.ok ? { ok: true, value: { ids: unique, set: checked.value, ...tags } } : checked;
  },

  reads: (edit) => [
    ...edit.ids.map((id) => ({ table: "transactions", key: { id } })),
    ...edit.ids.map((id) => ({ table: "transaction_overrides", key: { transaction_id: id } })),
    ...(tagged(edit)
      ? edit.ids.map((id) => ({ table: "transaction_tags", key: { transaction_id: id } }))
      : []),
  ],

  accounts: (rows, { ids }) =>
    rows
      .slice(0, ids.length)
      .flatMap((r) => (r && typeof r.account_id === "string" ? [r.account_id] : [])),

  plan(rows, edit, now) {
    const { ids, set } = edit;
    const missing = ids.filter((_, i) => !rows[i]);
    if (missing.length) return missingTransactions(missing);
    const ops: Op[] = [];
    const preview = ids.flatMap((id, i) => {
      if (!Object.keys(set).length) return [];
      const planned = updateTransaction.plan(
        [rows[i] ?? null, rows[ids.length + i] ?? null],
        { id, set },
        now,
      );
      if (!planned.ok) return [];
      ops.push(...planned.plan.ops);
      return planned.plan.preview ?? [];
    });
    if (tagged(edit))
      ids.forEach((id, i) => {
        const values = { tag_ids: nextTags(rows[2 * ids.length + i] ?? null, edit) };
        ops.push({
          kind: "upsert",
          table: "transaction_tags",
          key: { transaction_id: id },
          values,
        });
      });
    return { ok: true, plan: { ops, preview } };
  },
};

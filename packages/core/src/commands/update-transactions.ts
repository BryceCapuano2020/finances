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
}

const isIds = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every((id) => typeof id === "string" && id !== "");

export const updateTransactions: Command<TransactionsEdit> = {
  name: "update_transactions",
  object: "transaction",
  destructive: false,

  parse(raw) {
    const { ids, set } = (typeof raw === "object" && raw !== null ? raw : {}) as {
      ids?: unknown;
      set?: unknown;
    };
    if (!isIds(ids)) return { ok: false, error: "ids must list transaction ids" };
    const unique = [...new Set(ids)];
    if (unique.length > MAX_ROWS_PER_CALL)
      return { ok: false, error: `at most ${MAX_ROWS_PER_CALL} transactions a call` };
    const checked = validatePatch(transactionObject, set);
    return checked.ok ? { ok: true, value: { ids: unique, set: checked.value } } : checked;
  },

  reads: ({ ids }) => [
    ...ids.map((id) => ({ table: "transactions", key: { id } })),
    ...ids.map((id) => ({ table: "transaction_overrides", key: { transaction_id: id } })),
  ],

  plan(rows, { ids, set }, now) {
    const missing = ids.filter((_, i) => !rows[i]);
    if (missing.length) return missingTransactions(missing);
    const ops: Op[] = [];
    const preview = ids.flatMap((id, i) => {
      const planned = updateTransaction.plan(
        [rows[i] ?? null, rows[ids.length + i] ?? null],
        { id, set },
        now,
      );
      if (!planned.ok) return [];
      ops.push(...planned.plan.ops);
      return planned.plan.preview;
    });
    return { ok: true, plan: { ops, preview } };
  },
};

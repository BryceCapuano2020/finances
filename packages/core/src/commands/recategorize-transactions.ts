import { fieldRows } from "../changes/rows.ts";
import type { ChangeRecord, ChangeRow } from "../changes/types.ts";
import { bankNameAfter } from "../merchant/source.ts";
import type { Command, Op } from "./types.ts";
import { overrideRecord } from "./update-transaction.ts";
import { missingTransactions } from "./update-transactions.ts";

export interface TransactionState {
  id: string;
  categoryId: string | null;
  merchant: string;
  tagIds?: string[];
  countAsSpending?: boolean;
}

const isStrings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

export const isTransactionState = (v: unknown): v is TransactionState => {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.merchant === "string" &&
    (r.categoryId === null || typeof r.categoryId === "string") &&
    (r.tagIds === undefined || isStrings(r.tagIds)) &&
    (r.countAsSpending === undefined || typeof r.countAsSpending === "boolean")
  );
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const transactionPlan = (row: ChangeRecord, s: TransactionState) => {
  const after: ChangeRecord = { ...row, category_id: s.categoryId, merchant: s.merchant };
  // A renamed row keeps the bank's name, which pairs a pending charge with its posted row.
  if (s.merchant !== row.merchant) {
    const current = (row.merchant ?? null) as string | null;
    after.bank_merchant = bankNameAfter(current, row.bank_merchant as string | null, s.merchant);
  }
  if (same(row, after)) return null;
  const { id: _, ...values } = after;
  return {
    op: { kind: "upsert", table: "transactions", key: { id: s.id }, values } as Op,
    rows: fieldRows("transaction", s.id, row, after),
  };
};

const tagPlan = (current: ChangeRecord | null, s: TransactionState) => {
  const before = { tag_ids: current?.tag_ids ?? [] };
  const after = { tag_ids: [...(s.tagIds ?? [])].sort() };
  if (same(before, after)) return null;
  return {
    op: {
      kind: "upsert",
      table: "transaction_tags",
      key: { transaction_id: s.id },
      values: after,
    } as Op,
    rows: fieldRows("transaction", s.id, before, after),
  };
};

const overridePlan = (current: ChangeRecord | null, s: TransactionState, now: string) => {
  if (!current && s.countAsSpending === undefined) return null;
  const count = s.countAsSpending === undefined ? null : Number(s.countAsSpending);
  if (current && (current.count_as_spending ?? null) === count) return null;
  const values = { category_override: current?.category_override ?? 0, count_as_spending: count };
  const before = current ? overrideRecord(current) : {};
  const after = overrideRecord({ ...current, ...values, transaction_id: s.id });
  return {
    op: {
      kind: "upsert",
      table: "transaction_overrides",
      key: { transaction_id: s.id },
      values: { ...values, updated_at: now },
    } as Op,
    rows: fieldRows("transaction", s.id, before, after, true),
  };
};

type Step = { op: Op; rows: ChangeRow[] } | null;

export const recategorizeTransactions: Command<TransactionState[]> = {
  name: "recategorize_transactions",
  object: "transaction",
  destructive: false,

  parse: (raw) =>
    Array.isArray(raw) && raw.every(isTransactionState)
      ? { ok: true, value: raw }
      : { ok: false, error: "rows must list transaction states" },

  reads: (states) => [
    ...states.map((s) => ({ table: "transactions", key: { id: s.id } })),
    ...states.map((s) => ({ table: "transaction_tags", key: { transaction_id: s.id } })),
    ...states.map((s) => ({ table: "transaction_overrides", key: { transaction_id: s.id } })),
  ],

  plan(rows, states, now) {
    const n = states.length;
    const missing = states.filter((_, i) => !rows[i]).map((s) => s.id);
    if (missing.length) return missingTransactions(missing);
    const steps: Step[] = [
      ...states.map((s, i) => transactionPlan(rows[i] as ChangeRecord, s)),
      ...states.map((s, i) => tagPlan(rows[n + i] ?? null, s)),
      ...states.map((s, i) => overridePlan(rows[2 * n + i] ?? null, s, now)),
    ];
    const taken = steps.filter((s) => s !== null);
    return {
      ok: true,
      plan: { ops: taken.map((s) => s.op), preview: taken.flatMap((s) => s.rows) },
    };
  },
};

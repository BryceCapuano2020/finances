import { fieldRows } from "../changes/rows.ts";
import type { ChangeRecord, JsonValue } from "../changes/types.ts";
import type { IsoDate } from "../domain.ts";
import { transactionObject } from "../objects/transaction.ts";
import { validatePatch } from "../objects/validate.ts";
import type { Command } from "./types.ts";

export interface TransactionPatch {
  categoryId?: string | null;
  notes?: string;
  reviewed?: boolean;
  countAsSpending?: boolean;
  merchant?: string;
  date?: IsoDate;
  goalId?: string | null;
}

export interface TransactionEdit {
  id: string;
  set: TransactionPatch;
}

const OVERRIDE_FIELDS = [
  "transaction_id",
  "category_id",
  "category_override",
  "notes",
  "reviewed",
  "count_as_spending",
  "merchant",
  "date",
  "goal_id",
];

export const MAX_MERCHANT = 100;

const flag = (value: boolean | undefined, kept: JsonValue | undefined): JsonValue =>
  value === undefined ? (kept ?? null) : value ? 1 : 0;

const nextOverride = (current: ChangeRecord | null, set: TransactionPatch): ChangeRecord => {
  const recategorized = set.categoryId !== undefined;
  return {
    category_id: recategorized ? (set.categoryId ?? null) : (current?.category_id ?? null),
    category_override: recategorized ? 1 : (current?.category_override ?? 0),
    notes: set.notes ?? current?.notes ?? null,
    reviewed: flag(set.reviewed, current?.reviewed),
    count_as_spending: flag(set.countAsSpending, current?.count_as_spending),
    merchant: set.merchant ?? current?.merchant ?? null,
    date: set.date ?? current?.date ?? null,
    goal_id: set.goalId === undefined ? (current?.goal_id ?? null) : set.goalId,
  };
};

const merchantError = (set: TransactionPatch) =>
  set.merchant !== undefined && (set.merchant.trim() === "" || set.merchant.length > MAX_MERCHANT)
    ? `merchant must be 1 to ${MAX_MERCHANT} characters`
    : null;

export const parsePatch = (set: unknown) => {
  const checked = validatePatch(transactionObject, set);
  if (!checked.ok) return checked;
  const patch = checked.value as TransactionPatch;
  const error = merchantError(patch);
  if (error) return { ok: false as const, error };
  return {
    ok: true as const,
    value: patch.merchant === undefined ? patch : { ...patch, merchant: patch.merchant.trim() },
  };
};

export const goalReads = (goalIds: (string | null | undefined)[]) =>
  [...new Set(goalIds.filter((g): g is string => typeof g === "string"))].map((id) => ({
    table: "goals",
    key: { id },
  }));

export const overrideRecord = (row: ChangeRecord | null): ChangeRecord =>
  Object.fromEntries(OVERRIDE_FIELDS.map((f) => [f, row?.[f] ?? null]));

export const updateTransaction: Command<TransactionEdit> = {
  name: "update_transaction",
  object: "transaction",
  destructive: false,

  parse(raw) {
    const { id, set } = (typeof raw === "object" && raw !== null ? raw : {}) as {
      id?: unknown;
      set?: unknown;
    };
    if (typeof id !== "string" || id === "") return { ok: false, error: "id is required" };
    const checked = parsePatch(set);
    return checked.ok ? { ok: true, value: { id, set: checked.value } } : checked;
  },

  reads: ({ id, set }) => [
    { table: "transactions", key: { id } },
    { table: "transaction_overrides", key: { transaction_id: id } },
    ...goalReads([set.goalId]),
  ],

  plan([transaction, current, goal], { id, set }, now) {
    if (!transaction) return { ok: false, code: "not_found", message: "transaction not found" };
    if (typeof set.goalId === "string" && !goal)
      return { ok: false, code: "not_found", message: "goal not found" };
    const values = { ...nextOverride(current ?? null, set), updated_at: now };
    const before = current ? overrideRecord(current) : {};
    const after = overrideRecord({ ...values, transaction_id: id });
    return {
      ok: true,
      plan: {
        ops: [
          { kind: "upsert", table: "transaction_overrides", key: { transaction_id: id }, values },
        ],
        preview: fieldRows("transaction", id, before, after, true),
      },
    };
  },
};

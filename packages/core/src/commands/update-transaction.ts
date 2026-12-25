import { FIRST_HAND_DAY } from "../accounts/hand.ts";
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
  countAsSpending?: boolean | null;
  categoryFromUser?: boolean;
  merchant?: string;
  date?: IsoDate;
}

export interface TransactionEdit {
  id: string;
  set: TransactionPatch;
  today?: IsoDate;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const parseToday = (today: unknown) =>
  today === undefined || (typeof today === "string" && DAY.test(today))
    ? { ok: true as const, value: today === undefined ? {} : { today: today as IsoDate } }
    : { ok: false as const, error: "today must be YYYY-MM-DD" };

const OVERRIDE_FIELDS = [
  "transaction_id",
  "category_id",
  "category_override",
  "notes",
  "reviewed",
  "count_as_spending",
  "merchant",
  "date",
];

export const MAX_MERCHANT = 100;

const flag = (value: boolean | null | undefined, kept: JsonValue | undefined): JsonValue =>
  value === undefined ? (kept ?? null) : value === null ? null : value ? 1 : 0;

const nextOverride = (current: ChangeRecord | null, set: TransactionPatch): ChangeRecord => {
  const recategorized = set.categoryId !== undefined;
  return {
    category_id: recategorized ? (set.categoryId ?? null) : (current?.category_id ?? null),
    category_override:
      set.categoryFromUser === undefined
        ? recategorized
          ? 1
          : (current?.category_override ?? 0)
        : set.categoryFromUser
          ? 1
          : 0,
    notes: set.notes ?? current?.notes ?? null,
    reviewed: flag(set.reviewed, current?.reviewed),
    count_as_spending: flag(set.countAsSpending, current?.count_as_spending),
    merchant: set.merchant ?? current?.merchant ?? null,
    date: set.date ?? current?.date ?? null,
  };
};

const merchantError = (set: TransactionPatch) =>
  set.merchant !== undefined && (set.merchant.trim() === "" || set.merchant.length > MAX_MERCHANT)
    ? `merchant must be 1 to ${MAX_MERCHANT} characters`
    : null;

const isUndoField = ([key, value]: [string, unknown]) =>
  key === "categoryFromUser" || (key === "countAsSpending" && value === null);

export const parsePatch = (set: unknown) => {
  const entries =
    typeof set === "object" && set !== null && !Array.isArray(set) ? Object.entries(set) : null;
  const undo = entries?.filter(isUndoField) ?? [];
  const bad = undo.find(([key, value]) => key === "categoryFromUser" && typeof value !== "boolean");
  if (bad) return { ok: false as const, error: "categoryFromUser must be a valid boolean" };
  const flagged = undo.some(([key]) => key === "categoryFromUser");
  if (flagged && !entries?.some(([key]) => key === "categoryId"))
    return { ok: false as const, error: "categoryFromUser needs categoryId in the same patch" };
  const rest = entries?.filter((entry) => !isUndoField(entry)) ?? [];
  const checked =
    undo.length && rest.length === 0
      ? { ok: true as const, value: {} }
      : validatePatch(transactionObject, undo.length ? Object.fromEntries(rest) : set);
  if (!checked.ok) return checked;
  const patch = { ...checked.value, ...Object.fromEntries(undo) } as TransactionPatch;
  const error = merchantError(patch);
  if (error) return { ok: false as const, error };
  return {
    ok: true as const,
    value: patch.merchant === undefined ? patch : { ...patch, merchant: patch.merchant.trim() },
  };
};

export const overrideRecord = (row: ChangeRecord | null): ChangeRecord =>
  Object.fromEntries(OVERRIDE_FIELDS.map((f) => [f, row?.[f] ?? null]));

export const updateTransaction: Command<TransactionEdit> = {
  name: "update_transaction",
  object: "transaction",
  destructive: false,

  parse(raw) {
    const { id, set, today } = (typeof raw === "object" && raw !== null ? raw : {}) as {
      id?: unknown;
      set?: unknown;
      today?: unknown;
    };
    if (typeof id !== "string" || id === "") return { ok: false, error: "id is required" };
    const day = parseToday(today);
    if (!day.ok) return day;
    const checked = parsePatch(set);
    return checked.ok ? { ok: true, value: { id, set: checked.value, ...day.value } } : checked;
  },

  reads: ({ id }) => [
    { table: "transactions", key: { id } },
    { table: "transaction_overrides", key: { transaction_id: id } },
  ],

  plan([transaction, current], { id, set, today }, now) {
    if (!transaction) return { ok: false, code: "not_found", message: "transaction not found" };
    if (set.date !== undefined && set.date < FIRST_HAND_DAY && id.startsWith("hand:"))
      return { ok: false, code: "invalid_input", message: "date cannot be before 2000" };
    if (set.date !== undefined && set.date > (today ?? now.slice(0, 10)))
      return { ok: false, code: "invalid_input", message: "date cannot be after today" };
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

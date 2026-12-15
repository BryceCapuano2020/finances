import type { ChangeRecord, JsonValue } from "./types.ts";

const SHORT_KEYS = ["date", "merchant", "amount_cents", "category_id"] as const;

const BOOLEAN_FIELDS = new Set([
  "reviewed",
  "pending",
  "count_as_spending",
  "hidden",
  "disabled",
  "rollover",
  "confirmed",
  "dismissed",
]);

export const isTransactionRecord = (value: unknown): value is ChangeRecord =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  "merchant" in value &&
  "account_id" in value;

export const shortTransaction = (record: ChangeRecord): ChangeRecord =>
  Object.fromEntries(SHORT_KEYS.map((k) => [k, record[k] ?? null]));

export const isShortTransaction = (value: unknown): value is ChangeRecord =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).every((k) => (SHORT_KEYS as readonly string[]).includes(k));

export const displayValue = (field: string, value: JsonValue): JsonValue => {
  if (field === "*" && isTransactionRecord(value)) return shortTransaction(value);
  if (BOOLEAN_FIELDS.has(field) && (value === 0 || value === 1)) return value === 1;
  return value;
};

export const sameValue = (a: unknown, b: unknown) => {
  const flat = (v: unknown) =>
    JSON.stringify(v, (_, x) => (typeof x === "boolean" ? (x ? 1 : 0) : x));
  return flat(a) === flat(b);
};

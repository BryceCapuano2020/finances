import type { ChangeRecord } from "../changes/types.ts";
import type { BankRow } from "./types.ts";

export const BANK_OWNED = [
  "account_id",
  "date",
  "amount_cents",
  "pending",
  "raw_description",
  "provider_category",
  "category_confidence",
  "logo_url",
  "counterparty",
] as const;

export const SET_ON_INSERT = ["merchant", "category_id", "notes", "reviewed"] as const;

export const CARRIED_TABLES = [
  "transaction_overrides",
  "transaction_tags",
  "transaction_flags",
  "transfer_pairs",
  "payback_links",
] as const;

export const ACCOUNT_BANK_OWNED = [
  "source",
  "external_id",
  "name",
  "official_name",
  "institution",
  "type",
  "subtype",
  "mask",
  "balance_cents",
] as const;

export const ACCOUNT_USER_OWNED = ["user_name", "hidden"] as const;

export const bankValues = (row: BankRow): ChangeRecord => ({
  account_id: row.account_id,
  date: row.date,
  amount_cents: row.amount_cents,
  pending: row.pending ? 1 : 0,
  raw_description: row.raw_description,
  provider_category: row.provider_category,
  category_confidence: row.category_confidence,
  logo_url: row.logo_url,
  counterparty: row.counterparty,
});

const defaults = (row: BankRow): ChangeRecord => ({
  merchant: row.merchant,
  category_id: null,
  notes: "",
  reviewed: 0,
});

export const userValues = (record: ChangeRecord): ChangeRecord =>
  Object.fromEntries(SET_ON_INSERT.map((f) => [f, record[f] ?? null]));

export const insertValues = (row: BankRow, from: ChangeRecord | null = null): ChangeRecord => ({
  ...bankValues(row),
  ...(from ? userValues(from) : defaults(row)),
});

export const bankChanged = (current: ChangeRecord, row: BankRow) => {
  const next = bankValues(row);
  return BANK_OWNED.some((f) => (current[f] ?? null) !== next[f]);
};

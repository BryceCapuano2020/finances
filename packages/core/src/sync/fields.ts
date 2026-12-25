import type { ChangeRecord } from "../changes/types.ts";
import type { BankDetails, BankRow } from "./types.ts";

export const DETAIL_FIELDS = [
  "authorized_date",
  "authorized_datetime",
  "datetime",
  "location_json",
  "payment_channel",
  "merchant_entity_id",
  "website",
  "counterparty_type",
  "counterparty_logo_url",
  "counterparty_website",
  "category_primary",
  "original_description",
] as const satisfies readonly (keyof BankDetails)[];

export const detailValues = (row: Partial<BankDetails>): ChangeRecord =>
  Object.fromEntries(DETAIL_FIELDS.map((f) => [f, row[f] ?? null]));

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
  ...DETAIL_FIELDS,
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
  "available_cents",
  "credit_limit_cents",
  "persistent_account_id",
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
  ...detailValues(row),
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

// The bank often names a pending charge badly. The posted row's name stands, and rules and the
// bank's category run again, unless the owner reviewed the pending row. A hand change lives in the
// override, which moves to the posted row either way.
export const postedValues = (
  row: BankRow,
  pending: ChangeRecord,
  override: ChangeRecord | null,
): ChangeRecord =>
  Number(override?.reviewed ?? pending.reviewed) === 1
    ? {
        ...insertValues(row, pending),
        // The carried name may be a rename, so the posted row keeps the bank's own.
        ...(pending.merchant === row.merchant ? {} : { bank_merchant: row.merchant }),
      }
    : { ...insertValues(row, pending), merchant: row.merchant, category_id: null };

export const bankChanged = (current: ChangeRecord, row: BankRow) => {
  const next = bankValues(row);
  return BANK_OWNED.some((f) => (current[f] ?? null) !== next[f]);
};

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

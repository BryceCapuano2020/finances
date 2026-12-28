import type { AccountType, Cents, IsoDate } from "../domain.ts";

export type CategoryConfidenceText = "very_high" | "high" | "medium" | "low" | "unknown";

export interface BankDetails {
  authorized_date: IsoDate | null;
  authorized_datetime: string | null;
  datetime: string | null;
  location_json: string | null;
  payment_channel: string | null;
  merchant_entity_id: string | null;
  website: string | null;
  counterparty_type: string | null;
  counterparty_logo_url: string | null;
  counterparty_website: string | null;
  category_primary: string | null;
  original_description: string | null;
}

export interface BankRow extends Partial<BankDetails> {
  id: string;
  account_id: string;
  date: IsoDate;
  amount_cents: Cents;
  pending: boolean;
  merchant: string;
  raw_description: string;
  provider_category: string | null;
  category_confidence: CategoryConfidenceText | null;
  logo_url: string | null;
  counterparty: string | null;
  pending_transaction_id: string | null;
}

export interface BankAccount {
  id: string;
  external_id: string;
  name: string;
  official_name: string | null;
  institution: string;
  type: AccountType;
  subtype: string;
  mask: string | null;
  balance_cents: Cents | null;
  available_cents?: Cents | null;
  credit_limit_cents?: Cents | null;
  persistent_account_id?: string | null;
}

export interface ApplyBankChanges {
  item_id: string;
  rows: BankRow[];
  removed: string[];
  pair_ids: string[];
  link_ids: string[];
  hand?: { id: string; fields: string[] }[];
}

export interface RowPair {
  plaid_id: string;
  monarch_id: string;
}

export interface AdoptHistory {
  plaid_account: string;
  monarch_account: string;
  balance_dates: IsoDate[];
  plaid_rows: BankRow[];
  pairs: RowPair[];
  unmatched_monarch: string[];
  moved_monarch: string[];
  unmatched_plaid: string[];
  pair_ids: string[];
  link_ids: string[];
  closed_on?: IsoDate;
}

export interface LinkAccount {
  plaid_account: string;
  item_id: string;
  monarch_account: string | null;
}

export interface SyncAccounts {
  item_id: string;
  accounts: BankAccount[];
  /** Accounts of this connection that the bank's answer left out. */
  unreported?: { id: string; last_reported_on: string }[];
}

export interface MatchableAccount {
  id: string;
  name: string;
  institution: string;
  type: AccountType;
  mask: string | null;
  balance_cents: Cents;
  unlisted?: boolean | number;
}

export type AccountMatch =
  | { kind: "sure"; plaid: string; monarch: string }
  | { kind: "ambiguous"; plaid: string; candidates: string[] }
  | { kind: "new"; plaid: string };

export interface MatchableRow {
  id: string;
  date: IsoDate;
  amount_cents: Cents;
  merchant: string;
  raw_description: string;
  pending: boolean;
}

export interface RowMatches {
  sure: RowPair[];
  likely: RowPair[];
  unmatched_plaid: string[];
  unmatched_monarch: string[];
  older_monarch: string[];
  history: string[];
}

export interface AccountTieOut {
  account: string;
  ties: boolean;
  difference_cents: Cents;
  pending_cents: Cents;
}

export const UNMATCHED = "unmatched";
export type ReviewReason = typeof UNMATCHED;

export const LINKS_TABLE = "plaid_account_links";
export const FLAGS_TABLE = "transaction_flags";
export const TOMBSTONES_TABLE = "removed_bank_rows";
export const MERGED_TABLE = "merged_imports";
export const KEPT_TABLE = "kept_pending_edits";
export const BANK_ID_PREFIX = "plaid:";
export const IMPORTED_ID_PREFIX = "monarch:";

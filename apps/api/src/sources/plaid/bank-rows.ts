import type { BankRow } from "@finances/core";
import { bankDetails } from "./details.ts";
import { mapTransaction, type PlaidTransaction } from "./map.ts";

export const PLAID_PREFIX = "plaid:";

export const toBankRow = (t: PlaidTransaction): BankRow => {
  const row = mapTransaction(t);
  return {
    id: row.id,
    account_id: row.accountId,
    date: row.date,
    amount_cents: row.amountCents,
    pending: row.pending,
    merchant: row.merchant,
    raw_description: row.rawDescription,
    provider_category: row.providerCategory ?? null,
    category_confidence: row.categoryConfidence ?? null,
    logo_url: row.logoUrl ?? null,
    counterparty: row.counterparty ?? null,
    pending_transaction_id: t.pending_transaction_id
      ? `${PLAID_PREFIX}${t.pending_transaction_id}`
      : null,
    ...bankDetails(t),
  };
};

export { relatedIds } from "../../db/related-ids.ts";

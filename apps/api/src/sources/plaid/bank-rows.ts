import type { BankRow } from "@finances/core";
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
  };
};

export const relatedIds = async (db: D1Database, transactionIds: string[]) => {
  if (transactionIds.length === 0) return { pairIds: [], linkIds: [] };
  const ids = JSON.stringify(transactionIds);
  const [pairs, links] = await Promise.all([
    db
      .prepare(
        `SELECT id FROM transfer_pairs WHERE out_id IN (SELECT value FROM json_each(?1))
           OR in_id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(ids)
      .all<{ id: string }>(),
    db
      .prepare(
        `SELECT id FROM payback_links WHERE charge_id IN (SELECT value FROM json_each(?1))
           OR payback_id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(ids)
      .all<{ id: string }>(),
  ]);
  return {
    pairIds: pairs.results.map((r) => r.id),
    linkIds: links.results.map((r) => r.id),
  };
};

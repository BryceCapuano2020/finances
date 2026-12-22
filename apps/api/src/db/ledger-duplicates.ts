import type { MatchableRow } from "@finances/core";

export interface DuplicateRow extends MatchableRow {
  account_id: string;
  hand_category: boolean;
  excluded: boolean;
  renamed: boolean;
  redated: boolean;
  split: boolean;
  notes: boolean;
  tags: boolean;
  reviewed: boolean;
  payback: boolean;
  transfer: boolean;
}

export interface LedgerDuplicates {
  duplicateRows(accountIds: string[], from?: string, to?: string): Promise<DuplicateRow[]>;
  oldestRowDate(accountId: string): Promise<string | null>;
}

interface Stored {
  id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  raw_description: string;
  pending: number;
  hand_category: number;
  has_exclude: number;
  has_merchant: number;
  has_date: number;
  has_split: number;
  has_notes: number;
  has_tags: number;
  is_reviewed: number;
  has_payback: number;
  has_transfer: number;
}

export const ledgerDuplicates = (db: D1Database): LedgerDuplicates => ({
  async duplicateRows(accountIds, from, to) {
    const found = await db
      .prepare(
        `SELECT t.id, t.account_id, t.date, t.amount_cents, t.merchant, t.raw_description, t.pending,
           COALESCE(o.category_override, 0) AS hand_category,
           o.count_as_spending IS NOT NULL AS has_exclude,
           o.merchant IS NOT NULL AS has_merchant,
           o.date IS NOT NULL AS has_date,
           EXISTS (SELECT 1 FROM transaction_splits s WHERE s.transaction_id = t.id) AS has_split,
           COALESCE(o.notes, t.notes) <> '' AS has_notes,
           EXISTS (SELECT 1 FROM transaction_tags g WHERE g.transaction_id = t.id) AS has_tags,
           COALESCE(o.reviewed, t.reviewed) AS is_reviewed,
           EXISTS (SELECT 1 FROM payback_links p WHERE p.dismissed = 0
             AND (p.charge_id = t.id OR p.payback_id = t.id)) AS has_payback,
           EXISTS (SELECT 1 FROM transfer_pairs x WHERE x.dismissed = 0
             AND (x.out_id = t.id OR x.in_id = t.id)) AS has_transfer
         FROM transactions t LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
         WHERE t.account_id IN (SELECT value FROM json_each(?1))
           AND (?2 IS NULL OR t.date >= ?2) AND (?3 IS NULL OR t.date <= ?3)
         ORDER BY t.date, t.id`,
      )
      .bind(JSON.stringify(accountIds), from ?? null, to ?? null)
      .all<Stored>();
    return found.results.map((r) => ({
      id: r.id,
      account_id: r.account_id,
      date: r.date,
      amount_cents: r.amount_cents,
      merchant: r.merchant,
      raw_description: r.raw_description,
      pending: r.pending === 1,
      hand_category: r.hand_category === 1,
      excluded: r.has_exclude === 1,
      renamed: r.has_merchant === 1,
      redated: r.has_date === 1,
      split: r.has_split === 1,
      notes: r.has_notes === 1,
      tags: r.has_tags === 1,
      reviewed: r.is_reviewed === 1,
      payback: r.has_payback === 1,
      transfer: r.has_transfer === 1,
    }));
  },
  oldestRowDate: (accountId) =>
    db
      .prepare("SELECT MIN(date) AS oldest FROM transactions WHERE account_id = ?")
      .bind(accountId)
      .first<string | null>("oldest"),
});

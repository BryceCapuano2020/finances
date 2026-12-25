import {
  BANK_ID_PREFIX,
  type DuplicateRow,
  type ImportedRange,
  type MergedImport,
} from "@finances/core";

export type { DuplicateRow };

export interface LedgerDuplicates {
  duplicateRows(accountIds: string[], from?: string, to?: string): Promise<DuplicateRow[]>;
  importedAndBankAccounts(): Promise<string[]>;
  mergedImports(): Promise<MergedImport[]>;
  importedRanges(): Promise<ImportedRange[]>;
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
  category_id: string | null;
  notes: string;
  reviewed: number;
  override_json: string | null;
  split: string | null;
  has_tags: number;
  has_payback: number;
  is_paying_back: number;
  has_transfer: number;
}

export const ledgerDuplicates = (db: D1Database): LedgerDuplicates => ({
  async duplicateRows(accountIds, from, to) {
    const found = await db
      .prepare(
        `SELECT t.id, t.account_id, t.date, t.amount_cents, t.merchant, t.raw_description, t.pending,
           t.category_id, t.notes, t.reviewed,
           CASE WHEN o.transaction_id IS NOT NULL THEN json_object(
             'category_override', o.category_override, 'category_id', o.category_id,
             'notes', o.notes, 'reviewed', o.reviewed, 'count_as_spending', o.count_as_spending,
             'merchant', o.merchant, 'date', o.date) END AS override_json,
           (SELECT s.lines_json FROM transaction_splits s WHERE s.transaction_id = t.id) AS split,
           EXISTS (SELECT 1 FROM transaction_tags g WHERE g.transaction_id = t.id) AS has_tags,
           EXISTS (SELECT 1 FROM payback_links p WHERE p.dismissed = 0
             AND (p.charge_id = t.id OR p.payback_id = t.id)) AS has_payback,
           EXISTS (SELECT 1 FROM payback_links p WHERE p.dismissed = 0
             AND p.payback_id = t.id) AS is_paying_back,
           EXISTS (SELECT 1 FROM transfer_pairs x WHERE x.dismissed = 0
             AND (x.out_id = t.id OR x.in_id = t.id)) AS has_transfer
         FROM transactions t LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
         WHERE t.account_id IN (SELECT value FROM json_each(?1))
           AND t.account_id NOT IN (SELECT id FROM accounts WHERE opened_on IS NOT NULL)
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
      category_id: r.category_id,
      notes: r.notes,
      reviewed: r.reviewed,
      override: r.override_json === null ? null : JSON.parse(r.override_json),
      split: r.split,
      tags: r.has_tags === 1,
      payback: r.has_payback === 1,
      paid_back: r.is_paying_back === 1,
      transfer: r.has_transfer === 1,
    }));
  },
  async importedAndBankAccounts() {
    const found = await db
      .prepare(
        `SELECT account_id FROM transactions GROUP BY account_id
         HAVING SUM(instr(id, ?1) = 1) > 0 AND SUM(instr(id, ?1) <> 1) > 0`,
      )
      .bind(BANK_ID_PREFIX)
      .all<{ account_id: string }>();
    return found.results.map((r) => r.account_id);
  },
  async mergedImports() {
    const found = await db
      .prepare(
        "SELECT transaction_id AS id, account_id, kept_id AS keep_id, date FROM merged_imports",
      )
      .all<MergedImport>();
    return found.results;
  },
  async importedRanges() {
    const found = await db
      .prepare("SELECT account_id, start_date AS start, end_date AS end FROM statement_imports")
      .all<ImportedRange>();
    return found.results;
  },
  oldestRowDate: (accountId) =>
    db
      .prepare("SELECT MIN(date) AS oldest FROM transactions WHERE account_id = ?")
      .bind(accountId)
      .first<string | null>("oldest"),
});

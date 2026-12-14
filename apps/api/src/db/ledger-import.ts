import type { StatementLedgerRow } from "@finances/core";

export interface LedgerImport {
  statementRows(accountId: string, start: string, end: string): Promise<StatementLedgerRow[]>;
  newestBalanceDate(accountId: string): Promise<string | null>;
}

export const ledgerImport = (db: D1Database): LedgerImport => ({
  async statementRows(accountId, start, end) {
    const found = await db
      .prepare(
        `SELECT id, date, amount_cents, raw_description AS description FROM transactions
         WHERE account_id = ? AND date >= ? AND date <= ? ORDER BY date, id`,
      )
      .bind(accountId, start, end)
      .all<StatementLedgerRow>();
    return found.results;
  },
  async newestBalanceDate(accountId) {
    return db
      .prepare("SELECT MAX(date) AS newest FROM account_balances WHERE account_id = ?")
      .bind(accountId)
      .first<string | null>("newest");
  },
});

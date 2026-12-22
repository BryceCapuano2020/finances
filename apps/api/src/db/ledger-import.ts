import type { StatementLedgerRow } from "@finances/core";

export interface LedgerImport {
  statementRows(accountId: string, start: string, end: string): Promise<StatementLedgerRow[]>;
  /** Rows a person merged away or deleted, as they were. */
  removedRows(
    accountId: string,
    start: string,
    end: string,
  ): Promise<Omit<StatementLedgerRow, "id">[]>;
  newestStatementEnd(accountId: string): Promise<string | null>;
  /** When a person or assistant last typed this balance, as a timestamp. */
  balanceTypedAt(accountId: string): Promise<string | null>;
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
  async removedRows(accountId, start, end) {
    // Lines carry at most 500 characters, and a longer row would refuse the whole import.
    const found = await db
      .prepare(
        `SELECT date, amount_cents, substr(description, 1, 500) AS description FROM removed_bank_rows
         WHERE account_id = ? AND date >= ? AND date <= ? ORDER BY date, transaction_id`,
      )
      .bind(accountId, start, end)
      .all<Omit<StatementLedgerRow, "id">>();
    return found.results;
  },
  async newestStatementEnd(accountId) {
    return db
      .prepare("SELECT MAX(end_date) AS newest FROM statement_imports WHERE account_id = ?")
      .bind(accountId)
      .first<string | null>("newest");
  },
  // An import and an undo also move the balance, and neither is typing one.
  async balanceTypedAt(accountId) {
    return db
      .prepare(
        `SELECT MAX(b.at) AS typed FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
         WHERE r.tbl = 'accounts' AND r.key_json = json_array(?)
           AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
           AND b.tool IS NOT 'import_statement' AND b.undoes IS NULL AND b.undone_by IS NULL
           AND json_extract(r.before_json, '$.balance_cents') != json_extract(r.after_json, '$.balance_cents')`,
      )
      .bind(accountId)
      .first<string | null>("typed");
  },
});

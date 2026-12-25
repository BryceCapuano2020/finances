// An unchanged balance leaves updated_at behind, so the last recorded day is its own.
export const dateStaleBalances = (db: D1Database) =>
  db
    .prepare(
      `UPDATE accounts SET updated_at = (SELECT MAX(date) || 'T12:00:00.000Z' FROM account_balances b
         WHERE b.account_id = accounts.id)
       WHERE balance_missing = 'stale' AND (SELECT MAX(date) FROM account_balances b
         WHERE b.account_id = accounts.id) > substr(updated_at, 1, 10)`,
    )
    .run();

export const firstBalances = async (db: D1Database, accounts: string[]) =>
  (
    await db
      .prepare(
        `SELECT account_id AS account, MIN(date) AS day, balance_cents AS cents FROM account_balances
         WHERE account_id IN (SELECT value FROM json_each(?)) GROUP BY account_id`,
      )
      .bind(JSON.stringify(accounts))
      .all<{ account: string; day: string; cents: number }>()
  ).results;

export const lastBalances = async (db: D1Database, accounts: string[]) =>
  (
    await db
      .prepare(
        `SELECT account_id AS account, MAX(date) AS day FROM account_balances
         WHERE account_id IN (SELECT value FROM json_each(?)) GROUP BY account_id`,
      )
      .bind(JSON.stringify(accounts))
      .all<{ account: string; day: string }>()
  ).results;

export interface KeptBalance {
  account: string;
  day: string;
  cents: number;
}

export const restoreBalances = (db: D1Database, kept: KeptBalance[]) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO account_balances (account_id, date, balance_cents)
       SELECT json_extract(value, '$.account'), json_extract(value, '$.day'),
         json_extract(value, '$.cents') FROM json_each(?)`,
    )
    .bind(JSON.stringify(kept))
    .run();

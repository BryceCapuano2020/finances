import type { IsoDate } from "@finances/core";

const IN_ACCOUNTS = "WHERE account_id IN (SELECT value FROM json_each(?))";

export const holdingsRead = (db: D1Database, accountIds: string[], on: IsoDate) =>
  db
    .prepare(
      `UPDATE plaid_account_listings SET holdings_read_on = ?, holdings_missed = NULL ${IN_ACCOUNTS}`,
    )
    .bind(on, JSON.stringify(accountIds))
    .run();

export const holdingsMissed = (db: D1Database, accountIds: string[], why: "loading" | "failed") =>
  db
    .prepare(`UPDATE plaid_account_listings SET holdings_missed = ? ${IN_ACCOUNTS}`)
    .bind(why, JSON.stringify(accountIds))
    .run();

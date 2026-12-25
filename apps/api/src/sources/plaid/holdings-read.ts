import type { IsoDate } from "@finances/core";

const IN_ACCOUNTS = "WHERE account_id IN (SELECT value FROM json_each(?))";

export const holdingsRead = (db: D1Database, accountIds: string[], on: IsoDate) =>
  db
    .prepare(
      `UPDATE plaid_account_listings SET holdings_read_on = ?, holdings_missed = NULL ${IN_ACCOUNTS}`,
    )
    .bind(on, JSON.stringify(accountIds))
    .run();

// A first sync has no listing row yet, and the mark must not be lost with it.
export const holdingsMissed = async (
  db: D1Database,
  accountIds: string[],
  day: IsoDate,
  why: "loading" | "failed",
) => {
  if (accountIds.length === 0) return;
  await db
    .prepare(
      `INSERT INTO plaid_account_listings (account_id, listed_on, holdings_missed)
       SELECT value, ?, ? FROM json_each(?) WHERE true
       ON CONFLICT(account_id) DO UPDATE SET holdings_missed = excluded.holdings_missed`,
    )
    .bind(day, why, JSON.stringify(accountIds))
    .run();
};

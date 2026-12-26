import type { RestoreBalances } from "@finances/core";

const DATE = "json_extract(r.key_json, '$[1]')";
const ACCOUNT = "json_extract(r.key_json, '$[0]')";
const CENTS = "json_extract(COALESCE(r.after_json, r.before_json), '$.balance_cents')";

/**
 * A link copies an imported account's history onto the bank account: one batch
 * writes the day on one and deletes it from the other. Those days are not the bank's.
 */
const COPIED = `SELECT MAX(CASE WHEN r.before_json IS NULL THEN ${ACCOUNT} END) AS account,
    ${DATE} AS date, ${CENTS} AS cents
  FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
  WHERE b.connection_id = ?1 AND b.undoes IS NULL AND r.tbl = 'account_balances'
  GROUP BY b.id, ${DATE}, ${CENTS}
  HAVING SUM(r.before_json IS NULL) > 0 AND SUM(r.after_json IS NULL) > 0`;

/** The bank's own removal, or the undo of a write the bank made. */
const TAKEN = `SELECT id, seq FROM change_batches
    WHERE connection_id = ?1 AND session_id IS NULL AND undoes IS NULL
  UNION ALL
  SELECT u.id, u.seq FROM change_batches u JOIN change_batches o ON o.id = u.undoes
    WHERE o.connection_id = ?1`;

/**
 * Daily balances an earlier undo took from these bank accounts, read from the
 * change log because the bank only sends today's. The newest removal of a day wins.
 */
export const lostBalances = async (
  db: D1Database,
  itemId: string,
  accounts: string[],
  before: string,
): Promise<RestoreBalances["balances"]> => {
  const { results } = await db
    .prepare(
      `WITH copied AS (${COPIED}), taken AS (${TAKEN}),
       lost AS (
         SELECT ${ACCOUNT} AS account, ${DATE} AS date, ${CENTS} AS cents, MAX(b.seq) AS seq
         FROM taken b JOIN change_rows r ON r.batch_id = b.id
         WHERE r.tbl = 'account_balances' AND r.after_json IS NULL
           AND ${ACCOUNT} IN (SELECT value FROM json_each(?2)) AND ${DATE} < ?3
         GROUP BY account, date
       )
       SELECT account, date, cents FROM lost
       WHERE (account, date, cents) NOT IN
         (SELECT account, date, cents FROM copied WHERE account IS NOT NULL)
       ORDER BY account, date`,
    )
    .bind(itemId, JSON.stringify(accounts), before)
    .all<RestoreBalances["balances"][number]>();
  return results;
};

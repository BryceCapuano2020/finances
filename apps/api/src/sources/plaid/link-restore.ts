import type { RestoreBalances } from "@finances/core";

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
      `SELECT json_extract(r.key_json, '$[0]') AS account, json_extract(r.key_json, '$[1]') AS date,
         json_extract(r.before_json, '$.balance_cents') AS cents, MAX(b.seq) AS seq
       FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
       WHERE b.connection_id = ?1 AND b.session_id IS NULL AND b.undoes IS NULL
         AND r.tbl = 'account_balances' AND r.after_json IS NULL
         AND json_extract(r.key_json, '$[0]') IN (SELECT value FROM json_each(?2))
         AND json_extract(r.key_json, '$[1]') < ?3
       GROUP BY account, date ORDER BY account, date`,
    )
    .bind(itemId, JSON.stringify(accounts), before)
    .all<RestoreBalances["balances"][number]>();
  return results.map(({ account, date, cents }) => ({ account, date, cents }));
};

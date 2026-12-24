import { PLAID_PREFIX } from "../../sources/plaid/bank-rows.ts";

const ACCOUNT = "json_extract(r.key_json, '$[0]')";

const OPEN = "b.undoes IS NULL AND b.undone_by IS NULL";

const HOLDS = `EXISTS (SELECT 1 FROM change_rows r WHERE r.batch_id = b.id AND NOT (
  r.tbl IN ('accounts', 'account_balances') AND ${ACCOUNT} LIKE '${PLAID_PREFIX}%'
  AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = ${ACCOUNT})))`;

export const stillHolds = async (db: D1Database, session: string) =>
  (await db
    .prepare(`SELECT 1 FROM change_batches b WHERE b.session_id = ? AND ${OPEN} AND ${HOLDS}`)
    .bind(session)
    .first()) !== null;

export const closeSpent = (db: D1Database, sessions: string[], by: string) =>
  db
    .prepare(
      `UPDATE change_batches AS b SET undone_by = ?2
       WHERE b.session_id IN (SELECT value FROM json_each(?1)) AND ${OPEN} AND NOT ${HOLDS}`,
    )
    .bind(JSON.stringify(sessions), by);

import { PAST_BANK_ROWS, refuseWhere } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";

const IN_IDS = "IN (SELECT value FROM json_each(?1))";

export const rows = async <T>(db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<T>()
  ).results;

export const addedByHand = async (db: D1Database, ids: string, sessions: string) =>
  (
    await rows(
      db,
      `SELECT 1 FROM transactions WHERE account_id ${IN_IDS} AND id NOT LIKE '${PLAID_PREFIX}%'
         AND id NOT IN (SELECT json_extract(r.key_json, '$[0]') FROM change_rows r
           JOIN change_batches b ON b.id = r.batch_id
           WHERE b.session_id IN (SELECT value FROM json_each(?2)) AND r.tbl = 'transactions') LIMIT 1`,
      ids,
      sessions,
    )
  ).length > 0;

const EDITS = `WITH here AS (
    SELECT t.id, t.id AS known, t.merchant, t.date FROM transactions t
      WHERE t.account_id ${IN_IDS}
    UNION SELECT t.id, json_extract(gone.key_json, '$[0]'), t.merchant, t.date
      FROM transactions t
      JOIN change_rows moved ON json_extract(moved.key_json, '$[0]') = t.id
        AND moved.tbl IN ('transaction_overrides', 'transaction_splits', 'transaction_tags')
      JOIN change_rows gone ON gone.batch_id = moved.batch_id AND gone.tbl = 'transactions'
        AND gone.after_json IS NULL
      WHERE t.account_id ${IN_IDS}
  ), bank AS (
    SELECT * FROM here
    UNION SELECT json_extract(r.key_json, '$[0]'), json_extract(r.key_json, '$[0]'),
      json_extract(COALESCE(r.after_json, r.before_json), '$.merchant'),
      json_extract(COALESCE(r.after_json, r.before_json), '$.date')
      FROM change_rows r WHERE r.tbl = 'transactions'
        AND json_extract(r.key_json, '$[0]') IN (${PAST_BANK_ROWS("?1")})
        AND json_extract(r.key_json, '$[0]') NOT IN (SELECT id FROM transactions UNION SELECT known FROM here)
  ), since AS (
    SELECT r.tbl, json_extract(r.key_json, '$[0]') AS id, r.before_json, r.after_json
      FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
      WHERE b.seq > (SELECT MIN(seq) FROM change_batches WHERE session_id = ?2 AND undone_by IS NULL)
        AND (b.session_id IS NULL OR (b.session_id <> ?2 AND b.session_id NOT LIKE ?2 || ':%'))
        AND b.undone_by IS NULL AND b.undoes IS NULL
        AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
  ), named AS (
    SELECT s.tbl, s.id FROM since s, json_each(?1) a
      WHERE instr(s.after_json, '"' || a.value)
        AND json_remove(COALESCE(s.before_json, '{}'), '$.position', '$.updated_at')
          <> json_remove(s.after_json, '$.position', '$.updated_at')
  ), moved_bills AS (
    SELECT json_extract(r.key_json, '$[0]') AS id,
      json_extract(r.after_json, '$.account_id') AS given FROM change_batches b
      JOIN change_rows r ON r.batch_id = b.id
      WHERE (b.session_id = ?2 OR b.session_id LIKE ?2 || ':%') AND r.tbl = 'schedule_entries'
        AND json_extract(r.before_json, '$.account_id') NOT IN (SELECT value FROM json_each(?1))
  )
  SELECT id, merchant AS name, date FROM bank WHERE EXISTS (
    SELECT 1 FROM since s WHERE CASE
      WHEN s.tbl IN ('transactions', 'transaction_overrides', 'transaction_splits',
        'transaction_flags', 'transaction_tags') THEN s.id = bank.known
      WHEN s.tbl IN ('transfer_pairs', 'payback_links') THEN EXISTS (
        SELECT 1 FROM json_each(COALESCE(s.after_json, s.before_json)) WHERE value = bank.known)
      ELSE 0 END)
  UNION SELECT id, json_extract(before_json, '$.merchant'), json_extract(before_json, '$.date')
    FROM since WHERE tbl = 'transactions' AND after_json IS NULL
      AND json_extract(before_json, '$.account_id') ${IN_IDS}
  UNION SELECT id, name, '' FROM accounts
    WHERE id ${IN_IDS} AND id IN (SELECT id FROM since WHERE tbl = 'accounts')
  UNION SELECT id, 'Rule ' || COALESCE(json_extract(criteria_json, '$.merchant.value'), ''), ''
    FROM rules WHERE id IN (SELECT id FROM named WHERE tbl = 'rules') AND EXISTS (
      SELECT 1 FROM json_each(criteria_json, '$.accountIds') WHERE value ${IN_IDS})
  UNION SELECT id, 'Filter ' || name, '' FROM saved_filters
    WHERE id IN (SELECT id FROM named WHERE tbl = 'saved_filters') AND EXISTS (
      SELECT 1 FROM json_each(query_json, '$.accountIds') WHERE value ${IN_IDS})
  UNION SELECT id, 'Bill ' || name, '' FROM schedule_entries
    WHERE id IN (SELECT id FROM named WHERE tbl = 'schedule_entries') AND account_id ${IN_IDS}
      AND NOT EXISTS (SELECT 1 FROM moved_bills m
        WHERE m.id = schedule_entries.id AND m.given = schedule_entries.account_id)
  UNION SELECT transaction_id, merchant, date FROM kept_pending_edits
    WHERE account_id ${IN_IDS} AND (json_extract(state_json, '$.override') IS NOT NULL
      OR json_extract(state_json, '$.split') IS NOT NULL OR json_array_length(state_json, '$.tags') > 0
      OR json_extract(state_json, '$.base.notes') <> '' OR json_extract(state_json, '$.base.reviewed') = 1)
`;

const ONCE_EACH = `SELECT id, MAX(name) AS name, MAX(date) AS date FROM (${EDITS})
  GROUP BY id ORDER BY date, name`;

const NAMED = 3;

/** What the person changed by hand since a match or a link, in words, or null. */
export const editedSince = async (
  db: D1Database,
  ids: string,
  session: string,
  what: "match" | "link",
) => {
  const found = await rows<{ name: string; date: string }>(db, ONCE_EACH, ids, session);
  if (!found.length) return null;
  const names = found.slice(0, NAMED).map((e) => `${e.name} ${e.date}`.trim());
  const more = found.length > NAMED ? ` and ${found.length - NAMED} more` : "";
  const count = found.length === 1 ? "1 edit" : `${found.length} edits`;
  return `Edited after the ${what}: ${count}, ${names.join(", ")}${more}. Undo those edits first`;
};

export const guardEdits = (db: D1Database, ids: string, session: string) =>
  refuseWhere(db, ONCE_EACH, ids, session);

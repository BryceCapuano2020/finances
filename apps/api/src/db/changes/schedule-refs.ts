const IN_BATCH = `id IN (SELECT json_extract(key_json, '$[0]') FROM change_rows
  WHERE batch_id = ?1 AND tbl = 'schedule_entries')`;

const CATEGORY = `UPDATE schedule_entries SET category_id =
    (SELECT into_id FROM category_merges WHERE from_id = schedule_entries.category_id
       AND into_id IN (SELECT id FROM categories))
  WHERE ${IN_BATCH} AND category_id NOT IN (SELECT id FROM categories)`;

const UNDOES_THE_LINK = `EXISTS (SELECT 1 FROM change_rows r, plaid_account_links l
  WHERE r.batch_id = ?1 AND r.tbl = 'schedule_entries'
    AND json_extract(r.key_json, '$[0]') = schedule_entries.id
    AND l.monarch_account_id = json_extract(r.before_json, '$.account_id')
    AND l.plaid_account_id = json_extract(r.after_json, '$.account_id'))`;

const TOOK_OVER = `(SELECT MIN(plaid_account_id) FROM plaid_account_links l
  WHERE l.monarch_account_id = schedule_entries.account_id
    AND l.plaid_account_id IN (SELECT id FROM accounts))`;

const ACCOUNT = `UPDATE schedule_entries SET account_id =
    COALESCE(${TOOK_OVER}, (SELECT id FROM accounts WHERE id = schedule_entries.account_id))
  WHERE ${IN_BATCH} AND account_id IS NOT NULL AND NOT ${UNDOES_THE_LINK}`;

export const forwardScheduleRefs = (db: D1Database, undone: string) =>
  [CATEGORY, ACCOUNT].map((sql) => db.prepare(sql).bind(undone));

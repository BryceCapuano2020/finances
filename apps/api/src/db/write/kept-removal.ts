/** A removed bank's pending edits go without a history entry: nothing in them is shown. */
export const forgetKept = (db: D1Database, accountIds: string[]) =>
  db
    .prepare("DELETE FROM kept_pending_edits WHERE account_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(accountIds))
    .run();

const WAITING = `EXISTS (SELECT 1 FROM plaid_held_accounts
  WHERE item_id = ?1 AND matched_at IS NULL AND dismissed_at IS NULL)`;

const ids = async (db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<{ id: string }>()
  ).results.map((r) => r.id);

export const dueRemovals = (db: D1Database, itemId: string) =>
  ids(
    db,
    `SELECT k.transaction_id AS id FROM plaid_kept_removals k
     JOIN transactions t ON t.id = k.transaction_id
     JOIN accounts a ON a.id = k.account_id
     WHERE k.item_id = ?1 AND (a.closed_on IS NOT NULL OR NOT ${WAITING})
       AND (t.account_id = k.account_id OR t.pending = 1)`,
    itemId,
  );

/** What to remove now, given what the bank removed and what it listed again. */
export const removalsNow = async (
  db: D1Database,
  itemId: string,
  removed: string[],
  listedAgain: string[],
) => {
  await db.batch([
    db
      .prepare(
        "DELETE FROM plaid_kept_removals WHERE transaction_id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(listedAgain)),
    db
      .prepare(
        `INSERT OR IGNORE INTO plaid_kept_removals (transaction_id, account_id, item_id)
         SELECT t.id, t.account_id, ?1 FROM transactions t JOIN accounts a ON a.id = t.account_id
         WHERE t.id IN (SELECT value FROM json_each(?2)) AND a.closed_on IS NULL
           AND a.bank_last_reported_on IS NOT NULL AND ${WAITING}`,
      )
      .bind(itemId, JSON.stringify(removed)),
  ]);
  const kept = new Set(
    await ids(db, "SELECT transaction_id AS id FROM plaid_kept_removals WHERE item_id = ?", itemId),
  );
  return [
    ...new Set([...removed.filter((id) => !kept.has(id)), ...(await dueRemovals(db, itemId))]),
  ];
};

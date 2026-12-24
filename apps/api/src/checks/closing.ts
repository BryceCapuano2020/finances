export const closeQuietAlerts = (db: D1Database): D1PreparedStatement =>
  db.prepare(
    `DELETE FROM check_alerts
     WHERE (kind IN ('item_error', 'sync_stale')
         AND subject NOT IN (SELECT item_id FROM plaid_items WHERE status = 'live'))
       OR (kind IN ('tie_out', 'duplicates') AND subject NOT IN
         (SELECT a.id FROM accounts a
          LEFT JOIN plaid_item_accounts m ON m.account_id = a.id
          LEFT JOIN plaid_items i ON i.item_id = m.item_id
          WHERE a.closed_on IS NULL
            AND (i.status = 'live' OR (m.item_id IS NULL AND a.source <> 'plaid'))))`,
  );

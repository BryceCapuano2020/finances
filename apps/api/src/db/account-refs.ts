const naming = async (db: D1Database, table: string, column: string, ids: string[]) =>
  (
    await db
      .prepare(
        `SELECT id FROM ${table} WHERE EXISTS (
           SELECT 1 FROM (
             SELECT value FROM json_each(${column}, '$.accountIds')
             UNION ALL SELECT value FROM json_each(${column}, '$.exceptAccountIds'))
           WHERE value IN (SELECT value FROM json_each(?)))`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);

export const namingAccounts = async (db: D1Database, ids: string[]) => ({
  rule_ids: await naming(db, "rules", "criteria_json", ids),
  filter_ids: await naming(db, "saved_filters", "query_json", ids),
});

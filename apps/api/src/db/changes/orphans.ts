import { parseRecord, type StoredRow } from "./read.ts";

/** Connection rows keyed by the Plaid account they belong to. They only make sense while the item exists. */
const OF_ACCOUNT = ["plaid_raw_accounts"];

const accountOf = (r: StoredRow) => (JSON.parse(r.key_json) as string[])[0];

/**
 * Rows a redo would insert for a Plaid item that has since been deleted (Discard).
 * Putting them back would leave item accounts and raw rows nobody owns, so they are skipped.
 */
export const orphanedRows = async (db: D1Database, rows: StoredRow[]): Promise<StoredRow[]> => {
  const inserted = rows.filter((r) => r.tbl === "plaid_item_accounts" && r.before_json !== null);
  const itemOf = (r: StoredRow) => String(parseRecord(r.before_json)?.item_id);
  const itemIds = [...new Set(inserted.map(itemOf))];
  if (!itemIds.length) return [];
  const found = await db
    .prepare("SELECT item_id FROM plaid_items WHERE item_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(itemIds))
    .all<{ item_id: string }>();
  const alive = new Set(found.results.map((r) => r.item_id));
  const accounts = inserted.filter((r) => !alive.has(itemOf(r)));
  const gone = new Set(accounts.map(accountOf));
  return [
    ...accounts,
    ...rows.filter(
      (r) => OF_ACCOUNT.includes(r.tbl) && r.before_json !== null && gone.has(accountOf(r)),
    ),
  ];
};

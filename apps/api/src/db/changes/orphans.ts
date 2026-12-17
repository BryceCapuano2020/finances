import { PLAID_PREFIX } from "../../sources/plaid/bank-rows.ts";
import { parseRecord, type StoredRow } from "./read.ts";

const keyOf = (r: StoredRow) => String((JSON.parse(r.key_json) as string[])[0]);

/** Connection rows that only make sense while the item of their account exists, and the account each one belongs to. */
const OF_ACCOUNT: Record<string, (r: StoredRow) => string> = {
  plaid_raw_accounts: keyOf,
  plaid_raw_transactions: (r) =>
    `${PLAID_PREFIX}${JSON.parse(String(parseRecord(r.before_json)?.json)).account_id}`,
};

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
  const gone = new Set(accounts.map(keyOf));
  return [
    ...accounts,
    ...rows.filter((r) => r.before_json !== null && gone.has(OF_ACCOUNT[r.tbl]?.(r) ?? "")),
  ];
};

import { LINKS_TABLE } from "@finances/core";
import { PLAID_PREFIX } from "../../sources/plaid/bank-rows.ts";
import { capture } from "../changes/capture.ts";

const ANY_OF = "IN (SELECT value FROM json_each(?))";

const BANK_ROWS = `SELECT id FROM transactions WHERE account_id ${ANY_OF} AND id LIKE '${PLAID_PREFIX}%'`;

/** Ids the bank has had on these accounts and no other account holds now. */
export const PAST_BANK_ROWS = (
  ids: string,
) => `SELECT json_extract(key_json, '$[0]') FROM change_rows
  WHERE tbl = 'transactions' AND json_extract(key_json, '$[0]') LIKE '${PLAID_PREFIX}%'
    AND json_extract(COALESCE(after_json, before_json), '$.account_id') IN (SELECT value FROM json_each(${ids}))
    AND json_extract(key_json, '$[0]') NOT IN
      (SELECT id FROM transactions WHERE account_id NOT IN (SELECT value FROM json_each(${ids})))`;

const removal = (db: D1Database, table: string, key: string, where: string, ids: string) => {
  const params = Array<string>(where.split("?").length - 1).fill(ids);
  return {
    capture: capture(table, `SELECT ${key} FROM ${table} WHERE ${where}`, ...params),
    statement: db.prepare(`DELETE FROM ${table} WHERE ${where}`).bind(...params),
  };
};

/** Everything the bank wrote on these accounts, children first. */
export const bankData = (db: D1Database, ids: string) => {
  const ofRows = `transaction_id IN (${BANK_ROWS})`;
  const ends = (a: string, b: string) => `${a} IN (${BANK_ROWS}) OR ${b} IN (${BANK_ROWS})`;
  const owned = `account_id ${ANY_OF}`;
  return [
    ...["transaction_overrides", "transaction_splits", "transaction_flags", "transaction_tags"].map(
      (t) => removal(db, t, "DISTINCT transaction_id AS k0", ofRows, ids),
    ),
    removal(db, "transfer_pairs", "id AS k0", ends("out_id", "in_id"), ids),
    removal(db, "payback_links", "id AS k0", ends("charge_id", "payback_id"), ids),
    removal(db, "transactions", "id AS k0", `id IN (${BANK_ROWS})`, ids),
    removal(db, "schedule_entries", "id AS k0", `${owned} AND state = 'suggested'`, ids),
    removal(db, "kept_pending_edits", "transaction_id AS k0", owned, ids),
    removal(db, "account_balances", "account_id AS k0, date AS k1", owned, ids),
    removal(db, "holdings", "account_id AS k0, symbol AS k1", owned, ids),
    removal(db, "investment_flows", "plaid_id AS k0", owned, ids),
  ];
};

export const bankAccounts = (db: D1Database, ids: string) => [
  removal(db, LINKS_TABLE, "plaid_account_id AS k0", `plaid_account_id ${ANY_OF}`, ids),
  removal(db, "accounts", "id AS k0", `id ${ANY_OF}`, ids),
];

export const refuseWhere = (db: D1Database, query: string, ...params: string[]) =>
  db.prepare(`INSERT INTO write_guards (ok) SELECT 0 WHERE EXISTS (${query})`).bind(...params);

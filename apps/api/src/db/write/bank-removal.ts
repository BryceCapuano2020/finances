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

/** Read before an undo takes the rows away, so what hangs off them can still be found. */
export const bankRowIds = async (db: D1Database, ids: string) => {
  const { results } = await db
    .prepare(
      `SELECT id FROM transactions WHERE account_id IN (SELECT value FROM json_each(?1))
         AND id LIKE '${PLAID_PREFIX}%'
       UNION ${PAST_BANK_ROWS("?1")}
       UNION SELECT transaction_id FROM kept_pending_edits
         WHERE account_id IN (SELECT value FROM json_each(?1))
       UNION SELECT transaction_id FROM removed_bank_rows
         WHERE account_id IN (SELECT value FROM json_each(?1))`,
    )
    .bind(ids)
    .all<{ id: string }>();
  return JSON.stringify(results.map((r) => r.id));
};

/** Everything the bank wrote on these accounts, children first. */
export const bankData = (db: D1Database, ids: string, rowIds: string) => {
  const ofRows = `transaction_id ${ANY_OF}`;
  const ends = (a: string, b: string) => `${a} ${ANY_OF} OR ${b} ${ANY_OF}`;
  const owned = `account_id ${ANY_OF}`;
  return [
    ...["transaction_overrides", "transaction_splits", "transaction_flags", "transaction_tags"].map(
      (t) => removal(db, t, "DISTINCT transaction_id AS k0", ofRows, rowIds),
    ),
    removal(db, "transfer_pairs", "id AS k0", ends("out_id", "in_id"), rowIds),
    removal(db, "payback_links", "id AS k0", ends("charge_id", "payback_id"), rowIds),
    removal(db, "transactions", "id AS k0", `id IN (${BANK_ROWS})`, ids),
    removal(db, "schedule_entries", "id AS k0", `${owned} AND state = 'suggested'`, ids),
    removal(db, "removed_bank_rows", "transaction_id AS k0", owned, ids),
    removal(db, "kept_pending_edits", "transaction_id AS k0", owned, ids),
    removal(db, "account_balances", "account_id AS k0, date AS k1", owned, ids),
    removal(db, "holdings", "account_id AS k0, symbol AS k1", owned, ids),
    removal(db, "investment_flows", "plaid_id AS k0", owned, ids),
  ];
};

const reopenWholes = (db: D1Database, parts: string) => {
  const where = `id IN (SELECT part_of FROM accounts WHERE id ${ANY_OF} AND part_of IS NOT NULL)`;
  return {
    capture: capture("accounts", `SELECT id AS k0 FROM accounts WHERE ${where}`, parts),
    statement: db.prepare(`UPDATE accounts SET closed_on = NULL WHERE ${where}`).bind(parts),
  };
};

const ACCOUNT_LISTS = [
  ["rules", "criteria_json", "accountIds"],
  ["saved_filters", "query_json", "accountIds"],
  ["saved_filters", "query_json", "exceptAccountIds"],
] as const;

/** A part that goes with its bank comes off whatever still names the account it was part of. */
const forgetParts = (db: D1Database, ids: string) =>
  ACCOUNT_LISTS.map(([table, column, key]) => {
    const list = `json_each(${table}.${column}, '$.${key}')`;
    const gone = `SELECT json_extract(h.key_json, '$[0]') FROM change_rows h
      WHERE h.tbl = 'accounts'
        AND json_extract(h.after_json, '$.part_of') IN (SELECT value FROM ${list})
        AND json_extract(h.key_json, '$[0]') IN (SELECT value FROM ${list})
        AND NOT EXISTS (SELECT 1 FROM accounts a
          WHERE a.id = json_extract(h.key_json, '$[0]') AND a.id NOT ${ANY_OF})`;
    const where = `EXISTS (${gone})`;
    return {
      capture: capture(table, `SELECT id AS k0 FROM ${table} WHERE ${where}`, ids),
      statement: db
        .prepare(
          `UPDATE ${table} SET ${column} = json_set(${column}, '$.${key}', json((
             SELECT json_group_array(value) FROM ${list} WHERE value NOT IN (${gone}))))
           WHERE ${where}`,
        )
        .bind(ids, ids),
    };
  });

export const bankAccounts = (db: D1Database, ids: string) => [
  ...forgetParts(db, ids),
  reopenWholes(db, ids),
  removal(db, LINKS_TABLE, "plaid_account_id AS k0", `plaid_account_id ${ANY_OF}`, ids),
  removal(db, "accounts", "id AS k0", `id ${ANY_OF}`, ids),
];

export const nameDropped = (db: D1Database, dropped: number) =>
  dropped
    ? [
        db
          .prepare(
            "UPDATE change_batches SET summary = ? WHERE seq = (SELECT MAX(seq) FROM change_batches WHERE undoes IS NOT NULL)",
          )
          .bind(`Dropped ${dropped === 1 ? "1 edit" : `${dropped} edits`}`),
      ]
    : [];

export const refuseWhere = (db: D1Database, query: string, ...params: string[]) =>
  db.prepare(`INSERT INTO write_guards (ok) SELECT 0 WHERE EXISTS (${query})`).bind(...params);

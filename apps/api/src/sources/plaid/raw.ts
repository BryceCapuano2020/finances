import { chunked } from "../../db/write/chunks.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";

const BATCH = 100;

const UPSERT_TRANSACTION = `INSERT INTO plaid_raw_transactions (transaction_id, json, updated_at)
  VALUES (?1, ?2, ?3)
  ON CONFLICT(transaction_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at
  WHERE plaid_raw_transactions.json <> excluded.json`;

const UPSERT_ACCOUNT = `INSERT INTO plaid_raw_accounts (account_id, json, updated_at)
  VALUES (?1, ?2, ?3)
  ON CONFLICT(account_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at
  WHERE plaid_raw_accounts.json <> excluded.json`;

const store = async (
  db: D1Database,
  sql: string,
  entries: { id: string; json: string }[],
  now: string,
) => {
  for (const part of chunked(entries, BATCH))
    await db.batch(part.map((e) => db.prepare(sql).bind(e.id, e.json, now)));
};

const entriesOf = (rows: object[], idOf: (row: never) => string) =>
  rows.map((r) => ({ id: `${PLAID_PREFIX}${idOf(r as never)}`, json: JSON.stringify(r) }));

export const storeRawTransactions = (
  db: D1Database,
  rows: { transaction_id: string }[],
  now: string,
) =>
  store(
    db,
    UPSERT_TRANSACTION,
    entriesOf(rows, (r: { transaction_id: string }) => r.transaction_id),
    now,
  );

export const storeRawAccounts = (db: D1Database, rows: { account_id: string }[], now: string) =>
  store(
    db,
    UPSERT_ACCOUNT,
    entriesOf(rows, (r: { account_id: string }) => r.account_id),
    now,
  );

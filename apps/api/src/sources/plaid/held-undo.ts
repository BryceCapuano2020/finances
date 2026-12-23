import { dropBankAccounts } from "@finances/core";
import { d1Ledger } from "../../db/ledger.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { matchingSession, sessionAccounts } from "./held.ts";
import { applyRows } from "./sync-item.ts";
import { committed, SYNC_ACTOR } from "./writes.ts";

const IN_IDS = "IN (SELECT value FROM json_each(?1))";

const rows = async <T>(db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<T>()
  ).results;

const addedByHand = async (db: D1Database, ids: string, session: string) =>
  (
    await rows(
      db,
      `SELECT 1 FROM transactions WHERE account_id ${IN_IDS} AND id NOT LIKE '${PLAID_PREFIX}%'
         AND id NOT IN (SELECT json_extract(r.key_json, '$[0]') FROM change_rows r
           JOIN change_batches b ON b.id = r.batch_id
           WHERE b.session_id = ?2 AND r.tbl = 'transactions') LIMIT 1`,
      ids,
      session,
    )
  ).length > 0;

const clearSteps = (db: D1Database, itemId: string) =>
  db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId);

const holdAgain = (
  db: D1Database,
  itemId: string,
  ids: string,
  session: string,
  error: string | null,
) =>
  db.batch([
    clearSteps(db, itemId),
    db
      .prepare(
        "INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id) VALUES (?, 0, 'rollback', ?, ?)",
      )
      .bind(itemId, JSON.stringify({ error }), session),
    db
      .prepare(`UPDATE plaid_held_accounts SET matched_at = NULL WHERE account_id ${IN_IDS}`)
      .bind(ids),
    db.prepare(`DELETE FROM plaid_item_accounts WHERE account_id ${IN_IDS}`).bind(ids),
    db.prepare(`DELETE FROM plaid_account_listings WHERE account_id ${IN_IDS}`).bind(ids),
    db.prepare("UPDATE plaid_items SET link_error = ? WHERE item_id = ?").bind(error, itemId),
  ]);

const leftOn = async (db: D1Database, ids: string) => ({
  balances: await rows<{ account_id: string; date: string }>(
    db,
    `SELECT account_id, date FROM account_balances WHERE account_id ${IN_IDS}`,
    ids,
  ),
  holdings: await rows<{ account_id: string; symbol: string }>(
    db,
    `SELECT account_id, symbol FROM holdings WHERE account_id ${IN_IDS}`,
    ids,
  ),
  flows: (
    await rows<{ plaid_id: string }>(
      db,
      `SELECT plaid_id FROM investment_flows WHERE account_id ${IN_IDS}`,
      ids,
    )
  ).map((f) => f.plaid_id),
});

/** Takes one match back: the imports return and the accounts wait again. Safe to run twice. */
export const undoHeld = async (
  db: D1Database,
  itemId: string,
  session: string,
  stamp: string,
  error: string | null = null,
) => {
  const accounts = await sessionAccounts(db, session);
  if (!accounts.length) return "unknown" as const;
  const ids = JSON.stringify(accounts);
  const running = await matchingSession(db, itemId);
  if (running && running !== session) return "linking" as const;
  if (await addedByHand(db, ids, session)) return "added_by_hand" as const;
  const ledger = d1Ledger(db, () => stamp);
  await holdAgain(db, itemId, ids, session, error);
  const undone = await ledger.undoSession(session, { allowSync: true });
  const options = { actor: SYNC_ACTOR, connectionId: itemId };
  const bank = await rows<{ id: string }>(
    db,
    `SELECT id FROM transactions WHERE account_id ${IN_IDS} AND id LIKE '${PLAID_PREFIX}%'`,
    ids,
  );
  await applyRows(
    { db, ledger },
    { itemId },
    [],
    bank.map((r) => r.id),
    options,
  );
  committed(
    dropBankAccounts.name,
    await ledger.run(dropBankAccounts, { accounts, ...(await leftOn(db, ids)) }, options),
  );
  await db.batch([
    db
      .prepare(
        `DELETE FROM plaid_raw_transactions WHERE '${PLAID_PREFIX}' || json_extract(json, '$.account_id') ${IN_IDS}`,
      )
      .bind(ids),
    db.prepare(`DELETE FROM plaid_raw_accounts WHERE account_id ${IN_IDS}`).bind(ids),
    clearSteps(db, itemId),
  ]);
  return undone.kind === "done" ? undone.skipped : [];
};

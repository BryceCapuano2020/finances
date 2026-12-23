import { changeLog } from "../../db/changes/capture.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { bankAccounts, bankData, refuseWhere } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { matchingSession, sessionAccounts } from "./held.ts";
import { SYNC_ACTOR } from "./writes.ts";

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

const EDITS = `WITH bank AS (
    SELECT t.id, t.id AS known, t.merchant, t.date FROM transactions t
      WHERE t.account_id ${IN_IDS} AND t.id LIKE '${PLAID_PREFIX}%'
    UNION SELECT t.id, json_extract(gone.key_json, '$[0]'), t.merchant, t.date
      FROM transactions t
      JOIN change_rows moved ON json_extract(moved.key_json, '$[0]') = t.id
        AND moved.tbl IN ('transaction_overrides', 'transaction_splits', 'transaction_tags')
      JOIN change_rows gone ON gone.batch_id = moved.batch_id AND gone.tbl = 'transactions'
        AND gone.after_json IS NULL
      WHERE t.account_id ${IN_IDS}
  ), since AS (
    SELECT r.tbl, json_extract(r.key_json, '$[0]') AS id, r.before_json, r.after_json
      FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
      WHERE b.seq > (SELECT MIN(seq) FROM change_batches WHERE session_id = ?2)
        AND b.session_id IS NOT ?2 AND b.undone_by IS NULL AND b.undoes IS NULL
        AND json_extract(b.actor_json, '$.kind') IN ('user', 'agent')
  )
  SELECT id, merchant AS name, date FROM bank WHERE EXISTS (
    SELECT 1 FROM since s WHERE CASE
      WHEN s.tbl IN ('transactions', 'transaction_overrides', 'transaction_splits',
        'transaction_flags', 'transaction_tags') THEN s.id = bank.known
      WHEN s.tbl IN ('transfer_pairs', 'payback_links') THEN EXISTS (
        SELECT 1 FROM json_each(COALESCE(s.after_json, s.before_json)) WHERE value = bank.known)
      ELSE 0 END)
  UNION SELECT id, json_extract(before_json, '$.merchant'), json_extract(before_json, '$.date')
    FROM since WHERE tbl = 'transactions' AND after_json IS NULL AND id LIKE '${PLAID_PREFIX}%'
      AND json_extract(before_json, '$.account_id') ${IN_IDS}
  UNION SELECT id, name, '' FROM accounts
    WHERE id ${IN_IDS} AND id IN (SELECT id FROM since WHERE tbl = 'accounts')
  ORDER BY 3, 2`;

const NAMED = 3;

/** What the person changed by hand since the match, in words, or null. */
export const editedSinceMatch = async (db: D1Database, session: string) => {
  const ids = JSON.stringify(await sessionAccounts(db, session));
  const found = await rows<{ name: string; date: string }>(db, EDITS, ids, session);
  if (!found.length) return null;
  const names = found.slice(0, NAMED).map((e) => `${e.name} ${e.date}`.trim());
  const more = found.length > NAMED ? ` and ${found.length - NAMED} more` : "";
  const count = found.length === 1 ? "1 edit" : `${found.length} edits`;
  return `Edited after the match: ${count}, ${names.join(", ")}${more}. Undo those edits first`;
};

const holdAgain = (db: D1Database, itemId: string, ids: string, error: string | null) => [
  db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
  db
    .prepare(`UPDATE plaid_held_accounts SET matched_at = NULL WHERE account_id ${IN_IDS}`)
    .bind(ids),
  db.prepare(`DELETE FROM plaid_item_accounts WHERE account_id ${IN_IDS}`).bind(ids),
  db.prepare(`DELETE FROM plaid_account_listings WHERE account_id ${IN_IDS}`).bind(ids),
  db.prepare("UPDATE plaid_items SET link_error = ? WHERE item_id = ?").bind(error, itemId),
  db
    .prepare(
      `DELETE FROM plaid_raw_transactions WHERE '${PLAID_PREFIX}' || json_extract(json, '$.account_id') ${IN_IDS}`,
    )
    .bind(ids),
  db.prepare(`DELETE FROM plaid_raw_accounts WHERE account_id ${IN_IDS}`).bind(ids),
];

const rememberRollback = (db: D1Database, itemId: string, session: string, error: string | null) =>
  db.batch([
    db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
    db
      .prepare(
        "INSERT INTO plaid_link_steps (item_id, seq, command, input_json, session_id) VALUES (?, 0, 'rollback', ?, ?)",
      )
      .bind(itemId, JSON.stringify({ error }), session),
    db.prepare("UPDATE plaid_items SET link_error = ? WHERE item_id = ?").bind(error, itemId),
  ]);

/** Takes one match back in one write: the imports return and the accounts wait again. */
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
  if (running) await rememberRollback(db, itemId, session, error);
  const edited = await editedSinceMatch(db, session);
  if (edited) return { edited };
  const log = changeLog(db, SYNC_ACTOR, () => stamp);
  const logged = (removals: ReturnType<typeof bankData>) =>
    log.logged(
      removals.map((r) => r.capture),
      removals.map((r) => r.statement),
      { connectionId: itemId },
    );
  try {
    const undone = await d1Ledger(db, () => stamp).undoSession(session, {
      allowSync: true,
      alsoWhenStale: true,
      first: [db.prepare("PRAGMA defer_foreign_keys = on"), refuseWhere(db, EDITS, ids, session)],
      also: [
        ...logged(bankData(db, ids)),
        ...logged(bankAccounts(db, ids)),
        ...holdAgain(db, itemId, ids, error),
      ],
    });
    return undone.kind === "done"
      ? undone.skipped.filter((r) => !r.entityId.includes(PLAID_PREFIX))
      : [];
  } catch (e) {
    const late = await editedSinceMatch(db, session);
    if (late) return { edited: late };
    throw e;
  }
};

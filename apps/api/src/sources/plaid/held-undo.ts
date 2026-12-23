import { changeLog } from "../../db/changes/capture.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { bankAccounts, bankData } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { matchingSession, sessionAccounts } from "./held.ts";
import { addedByHand, editedSince, guardEdits } from "./undo-blockers.ts";
import { SYNC_ACTOR } from "./writes.ts";

const IN_IDS = "IN (SELECT value FROM json_each(?1))";

/** What the person changed by hand since the match, in words, or null. */
export const editedSinceMatch = async (db: D1Database, session: string) =>
  editedSince(db, JSON.stringify(await sessionAccounts(db, session)), session, "match");

export const heldBlocker = async (db: D1Database, itemId: string, session: string) => {
  const accounts = await sessionAccounts(db, session);
  if (!accounts.length) return "unknown" as const;
  const running = await matchingSession(db, itemId);
  if (running && running !== session) return "linking" as const;
  if (await addedByHand(db, JSON.stringify(accounts), JSON.stringify([session])))
    return "added_by_hand" as const;
  if (running) return null;
  const edited = await editedSinceMatch(db, session);
  return edited ? { edited } : null;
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
  if (await addedByHand(db, ids, JSON.stringify([session]))) return "added_by_hand" as const;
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
      first: [db.prepare("PRAGMA defer_foreign_keys = on"), guardEdits(db, ids, session)],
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

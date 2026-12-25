import { changeLog } from "../../db/changes/capture.ts";
import { closeSpent } from "../../db/changes/spent.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { bankAccounts, bankData, bankRowIds, nameDropped } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { matchingSession, sessionAccounts } from "./held.ts";
import { addedByHand, editedSince, guardEdits } from "./undo-blockers.ts";
import { SYNC_ACTOR } from "./writes.ts";

const IN_IDS = "IN (SELECT value FROM json_each(?1))";

/** What the person changed by hand since the match, or null. */
export const editedSinceMatch = async (db: D1Database, session: string, drop = 0) => {
  const accounts = JSON.stringify(await sessionAccounts(db, session));
  return (await editedSince(db, accounts, session, "match", drop)).blocked;
};

export const heldBlocker = async (db: D1Database, itemId: string, session: string, drop = 0) => {
  const accounts = await sessionAccounts(db, session);
  if (!accounts.length) return "unknown" as const;
  const running = await matchingSession(db, itemId);
  if (running && running !== session) return "linking" as const;
  if (await addedByHand(db, JSON.stringify(accounts), JSON.stringify([session])))
    return "added_by_hand" as const;
  if (running) return null;
  const blocked = await editedSinceMatch(db, session, drop);
  return blocked ? { blocked } : null;
};

const holdAgain = (db: D1Database, itemId: string, ids: string, error: string | null) => [
  db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
  db
    .prepare(
      `UPDATE plaid_held_accounts SET matched_at = NULL, answer_json = NULL WHERE account_id ${IN_IDS}`,
    )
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
  drop = 0,
) => {
  const accounts = await sessionAccounts(db, session);
  if (!accounts.length) return "unknown" as const;
  const ids = JSON.stringify(accounts);
  const running = await matchingSession(db, itemId);
  if (running && running !== session) return "linking" as const;
  if (await addedByHand(db, ids, JSON.stringify([session]))) return "added_by_hand" as const;
  if (running) await rememberRollback(db, itemId, session, error);
  const { blocked, dropped } = await editedSince(db, ids, session, "match", drop);
  if (blocked) return { blocked };
  const rowIds = await bankRowIds(db, ids);
  const log = changeLog(db, SYNC_ACTOR, () => stamp);
  const logged = (removals: ReturnType<typeof bankData>, id?: string) =>
    log.logged(
      removals.map((r) => r.capture),
      removals.map((r) => r.statement),
      { connectionId: itemId, ...(id && { id }) },
    );
  const removal = crypto.randomUUID();
  try {
    const undone = await d1Ledger(db, () => stamp).undoSession(session, {
      allowSync: true,
      alsoWhenStale: true,
      first: [db.prepare("PRAGMA defer_foreign_keys = on"), guardEdits(db, ids, session, drop)],
      also: [
        ...logged(bankData(db, ids, rowIds)),
        ...logged(bankAccounts(db, ids), removal),
        closeSpent(db, [session], removal),
        ...nameDropped(db, dropped),
        ...holdAgain(db, itemId, ids, error),
      ],
    });
    const skipped =
      undone.kind === "done"
        ? undone.skipped.filter((r) => !r.entityId.includes(PLAID_PREFIX))
        : [];
    return { skipped, dropped };
  } catch (e) {
    const late = await editedSince(db, ids, session, "match", drop);
    if (late.blocked) return { blocked: late.blocked };
    throw e;
  }
};

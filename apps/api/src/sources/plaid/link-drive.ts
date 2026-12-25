import type { ChangeRow } from "@finances/core";
import { closeQuietAlerts } from "../../checks/closing.ts";
import { changeLog } from "../../db/changes/capture.ts";
import { byKey, capture } from "../../db/changes/index.ts";
import { closeSpent } from "../../db/changes/spent.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { bankAccounts, bankData, bankRowIds, nameDropped } from "../../db/write/bank-removal.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { heldSessionPrefix, matchingSession } from "./held.ts";
import { undoHeld } from "./held-undo.ts";
import type { PlaidItems } from "./items.ts";
import { advanceLink, type ConfirmDeps, linkSession, setError } from "./link-confirm.ts";
import { ERASE_LOCK, isLocked, tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";
import { addedByHand, editedSince, guardEdits, rows } from "./undo-blockers.ts";
import { SYNC_ACTOR } from "./writes.ts";

const BUDGET_MS = 20_000;
const LOCK_MINUTES = 2;

export const linkLock = (itemId: string) => `link:${itemId}`;

const ITEM_ACCOUNTS = "SELECT account_id AS k0 FROM plaid_item_accounts WHERE item_id = ?";

const ITEM_TRANSACTIONS = `SELECT transaction_id FROM plaid_raw_transactions
  WHERE '${PLAID_PREFIX}' || json_extract(json, '$.account_id') IN (SELECT account_id FROM plaid_item_accounts WHERE item_id = ?)`;

const accountsMadeBy = async (db: D1Database, itemId: string, sessions: string, logged: boolean) =>
  (
    await rows<{ id: string }>(
      db,
      `SELECT a.account_id AS id FROM plaid_item_accounts a
       WHERE ?3 AND a.item_id = ?1 AND a.account_id LIKE '${PLAID_PREFIX}%'
       UNION SELECT json_extract(r.key_json, '$[0]') FROM change_rows r
         JOIN change_batches b ON b.id = r.batch_id
         WHERE r.tbl = 'accounts' AND r.before_json IS NULL AND b.undone_by IS NULL
           AND b.session_id IN (SELECT value FROM json_each(?2))
           AND json_extract(r.key_json, '$[0]') LIKE '${PLAID_PREFIX}%'`,
      itemId,
      sessions,
      logged ? "1" : "",
    )
  ).map((a) => a.id);

/** A bank linked before links were logged has no record of which accounts its link made. */
const linkIsLogged = async (db: D1Database, itemId: string, session: string) =>
  (
    await rows(
      db,
      `SELECT 1 FROM change_batches WHERE session_id = ?2
       UNION ALL SELECT 1 FROM plaid_items WHERE item_id = ?1 AND status = 'linking'`,
      itemId,
      session,
    )
  ).length > 0;

const linkScope = async (db: D1Database, itemId: string) => {
  const runs = syncRuns(db);
  const known = await runs.all(itemId);
  const matches = await db
    .prepare(
      `SELECT session_id AS id FROM change_batches WHERE substr(session_id, 1, length(?1)) = ?1
       GROUP BY session_id ORDER BY MAX(seq) DESC`,
    )
    .bind(heldSessionPrefix(itemId))
    .all<{ id: string }>();
  const session = linkSession(itemId);
  const sessions = [...known.map((run) => run.id), ...matches.results.map((m) => m.id), session];
  const logged = await linkIsLogged(db, itemId, session);
  const since = logged ? session : (matches.results.at(-1)?.id ?? session);
  const made = JSON.stringify(await accountsMadeBy(db, itemId, JSON.stringify(sessions), logged));
  return { runs, known, sessions, since, made };
};

const blockedBy = async (
  db: D1Database,
  scope: Awaited<ReturnType<typeof linkScope>>,
  drop: number,
) => {
  if (await addedByHand(db, scope.made, JSON.stringify(scope.sessions)))
    return "added_by_hand" as const;
  const { blocked, dropped } = await editedSince(db, scope.made, scope.since, "link", drop);
  return blocked ? { blocked } : { dropped };
};

export const linkBlocker = async (db: D1Database, itemId: string, drop = 0) => {
  const found = await blockedBy(db, await linkScope(db, itemId), drop);
  if (found === "added_by_hand") return found;
  return found.blocked ? { blocked: found.blocked } : null;
};

export const undoLink = async (
  db: D1Database,
  itemId: string,
  stamp: string,
  error: string | null = null,
  drop = 0,
) => {
  const scope = await linkScope(db, itemId);
  const found = await blockedBy(db, scope, drop);
  if (found === "added_by_hand") return found;
  if (found.blocked) return { blocked: found.blocked };
  const { dropped } = found;
  const { runs, known, sessions, since, made } = scope;
  const rowIds = await bankRowIds(db, made);
  const log = changeLog(db, SYNC_ACTOR, () => stamp);
  const removed = (removals: ReturnType<typeof bankData>, id?: string) =>
    log.logged(
      removals.map((r) => r.capture),
      removals.map((r) => r.statement),
      { connectionId: itemId, ...(id && { id }) },
    );
  const removal = crypto.randomUUID();
  const undo = d1Ledger(db, () => stamp).undoSession(sessions, {
    allowSync: true,
    alsoWhenStale: true,
    first: [db.prepare("PRAGMA defer_foreign_keys = on"), guardEdits(db, made, since, drop)],
    also: [
      ...removed(bankData(db, made, rowIds)),
      ...removed(bankAccounts(db, made), removal),
      closeSpent(db, sessions, removal),
      ...nameDropped(db, dropped),
      ...known.map((run) => runs.undone(run.id, stamp)),
      db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
    ],
    logged: {
      captures: [
        byKey("plaid_items", itemId),
        capture("plaid_item_accounts", ITEM_ACCOUNTS, itemId),
        capture("plaid_raw_accounts", ITEM_ACCOUNTS, itemId),
        capture(
          "plaid_raw_transactions",
          `SELECT transaction_id AS k0 FROM (${ITEM_TRANSACTIONS})`,
          itemId,
        ),
      ],
      statements: [
        db
          .prepare(
            `DELETE FROM plaid_raw_transactions WHERE transaction_id IN (${ITEM_TRANSACTIONS})`,
          )
          .bind(itemId),
        db
          .prepare(
            "DELETE FROM plaid_raw_accounts WHERE account_id IN (SELECT account_id FROM plaid_item_accounts WHERE item_id = ?)",
          )
          .bind(itemId),
        db
          .prepare(
            "DELETE FROM plaid_account_listings WHERE account_id IN (SELECT account_id FROM plaid_item_accounts WHERE item_id = ?)",
          )
          .bind(itemId),
        db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = ?").bind(itemId),
        db.prepare("DELETE FROM plaid_held_accounts WHERE item_id = ?").bind(itemId),
        db
          .prepare(
            "UPDATE plaid_items SET status = 'preview', cursor = NULL, link_error = ?, updated_at = ? WHERE item_id = ?",
          )
          .bind(error, stamp, itemId),
        closeQuietAlerts(db),
      ],
    },
  });
  let outcome: Awaited<typeof undo>;
  try {
    outcome = await undo;
  } catch (e) {
    const late = await editedSince(db, made, since, "link", drop);
    if (late.blocked) return { blocked: late.blocked };
    throw e;
  }
  const skipped: ChangeRow[] = [];
  if (outcome.kind === "done") skipped.push(...outcome.skipped);
  if (outcome.kind === "stale") skipped.push(...outcome.rows);
  return { skipped: skipped.filter((r) => !r.entityId.includes(PLAID_PREFIX)), dropped };
};

export const withLinkLock = async <T>(
  db: D1Database,
  itemId: string,
  now: Date,
  work: () => Promise<T>,
): Promise<T | null> => {
  const name = linkLock(itemId);
  if (!(await tryLock(db, now, name, LOCK_MINUTES))) return null;
  try {
    return (await isLocked(db, now, ERASE_LOCK)) ? null : await work();
  } finally {
    await unlock(db, name);
  }
};

export const driveLink = (
  deps: ConfirmDeps & { items: PlaidItems },
  itemId: string,
  until = Date.now() + BUDGET_MS,
) =>
  withLinkLock(deps.db, itemId, deps.now, async () => {
    const item = await deps.items.get(itemId);
    if (!item || item.status === "preview") return item?.status ?? null;
    const first = item.status === "linking";
    const session = first ? linkSession(itemId) : await matchingSession(deps.db, itemId);
    if (!session) return item.status;
    return advanceLink(deps, item, session, until, async (message) => {
      const stamp = deps.now.toISOString();
      const undone = first
        ? await undoLink(deps.db, itemId, stamp, message)
        : await undoHeld(deps.db, itemId, session, stamp, message);
      if (typeof undone === "object" && "blocked" in undone)
        await setError(deps.db, itemId, undone.blocked.message);
    });
  });

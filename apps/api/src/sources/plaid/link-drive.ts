import type { ChangeRow } from "@finances/core";
import { byKey, capture } from "../../db/changes/index.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { PLAID_PREFIX } from "./bank-rows.ts";
import { heldSessionPrefix, matchingSession } from "./held.ts";
import { undoHeld } from "./held-undo.ts";
import type { PlaidItems } from "./items.ts";
import { advanceLink, type ConfirmDeps, linkSession, setError } from "./link-confirm.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";

const BUDGET_MS = 20_000;
const LOCK_MINUTES = 2;

const linkLock = (itemId: string) => `link:${itemId}`;

const ITEM_ACCOUNTS = "SELECT account_id AS k0 FROM plaid_item_accounts WHERE item_id = ?";

const ITEM_TRANSACTIONS = `SELECT transaction_id FROM plaid_raw_transactions
  WHERE '${PLAID_PREFIX}' || json_extract(json, '$.account_id') IN (SELECT account_id FROM plaid_item_accounts WHERE item_id = ?)`;

export const undoLink = async (
  db: D1Database,
  itemId: string,
  stamp: string,
  error: string | null = null,
) => {
  const runs = syncRuns(db);
  const known = await runs.all(itemId);
  const matches = await db
    .prepare(
      `SELECT session_id AS id FROM change_batches WHERE substr(session_id, 1, length(?1)) = ?1
       GROUP BY session_id ORDER BY MAX(seq) DESC`,
    )
    .bind(heldSessionPrefix(itemId))
    .all<{ id: string }>();
  const outcome = await d1Ledger(db, () => stamp).undoSession(
    [...known.map((run) => run.id), ...matches.results.map((m) => m.id), linkSession(itemId)],
    {
      allowSync: true,
      alsoWhenStale: true,
      also: [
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
          db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = ?").bind(itemId),
          db.prepare("DELETE FROM plaid_held_accounts WHERE item_id = ?").bind(itemId),
          db
            .prepare(
              "UPDATE plaid_items SET status = 'preview', cursor = NULL, link_error = ?, updated_at = ? WHERE item_id = ?",
            )
            .bind(error, stamp, itemId),
        ],
      },
    },
  );
  const skipped: ChangeRow[] = [];
  if (outcome.kind === "done") skipped.push(...outcome.skipped);
  if (outcome.kind === "stale") skipped.push(...outcome.rows);
  return skipped;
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
    return await work();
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
      if (first) await undoLink(deps.db, itemId, stamp, message);
      else {
        const undone = await undoHeld(deps.db, itemId, session, stamp, message);
        if (typeof undone === "object" && "edited" in undone)
          await setError(deps.db, itemId, undone.edited);
      }
    });
  });

import type { ChangeRow } from "@finances/core";
import { d1Ledger } from "../../db/ledger.ts";
import type { PlaidItems } from "./items.ts";
import { advanceLink, type ConfirmDeps, linkSession } from "./link-confirm.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";

const BUDGET_MS = 20_000;
const LOCK_MINUTES = 2;

const linkLock = (itemId: string) => `link:${itemId}`;

export const undoLink = async (
  db: D1Database,
  itemId: string,
  stamp: string,
  error: string | null = null,
) => {
  const runs = syncRuns(db);
  const ledger = d1Ledger(db, () => stamp);
  const skipped: ChangeRow[] = [];
  const undo = async (sessionId: string) => {
    const outcome = await ledger.undoSession(sessionId, { allowSync: true });
    if (outcome.kind === "done") skipped.push(...outcome.skipped);
    if (outcome.kind === "stale") skipped.push(...outcome.rows);
  };
  for (const run of await runs.pending(itemId)) {
    await undo(run.id);
    await runs.markUndone(run.id, stamp);
  }
  await undo(linkSession(itemId));
  await db.batch([
    db.prepare("DELETE FROM plaid_link_steps WHERE item_id = ?").bind(itemId),
    db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = ?").bind(itemId),
    db
      .prepare(
        "UPDATE plaid_items SET status = 'preview', cursor = NULL, link_error = ?, updated_at = ? WHERE item_id = ?",
      )
      .bind(error, stamp, itemId),
  ]);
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
    if (item?.status !== "linking") return item?.status ?? null;
    return advanceLink(deps, item, until, async (message) => {
      await undoLink(deps.db, itemId, deps.now.toISOString(), message);
    });
  });

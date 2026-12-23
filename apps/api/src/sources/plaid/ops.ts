import type { ChangeRow } from "@finances/core";
import type { OverridableLedger } from "../../db/ledger.ts";
import { undoHeld } from "./held-undo.ts";
import type { PlaidItems } from "./items.ts";
import { undoLink, withLinkLock } from "./link-drive.ts";
import { tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";

const LINK_PREFIX = "link:";

export type UndoResult =
  | { kind: "done"; skipped: ChangeRow[]; batchId: string | null }
  | { kind: "nothing_restored"; skipped: ChangeRow[] }
  | {
      kind:
        | "unknown_item"
        | "unknown_run"
        | "undone"
        | "not_newest"
        | "sync_running"
        | "linking"
        | "added_by_hand";
    }
  | { kind: "edited"; message: string };

const undoLinkSession = async (db: D1Database, id: string, now: Date): Promise<UndoResult> => {
  const [, itemId = "", held] = id.split(":");
  const found = await db
    .prepare("SELECT 1 FROM plaid_items WHERE item_id = ?")
    .bind(itemId)
    .first();
  if (!found) return { kind: "unknown_item" } as const;
  if (!(await tryLock(db, now))) return { kind: "sync_running" } as const;
  try {
    const skipped = await withLinkLock(db, itemId, now, async () =>
      held ? undoHeld(db, itemId, id, now.toISOString()) : undoLink(db, itemId, now.toISOString()),
    );
    if (skipped === "unknown") return { kind: "unknown_run" };
    if (skipped === "added_by_hand" || skipped === "linking") return { kind: skipped };
    if (skipped && "edited" in skipped) return { kind: "edited", message: skipped.edited };
    return skipped ? { kind: "done", skipped, batchId: null } : { kind: "linking" };
  } finally {
    await unlock(db);
  }
};

export const undoRun = async (
  db: D1Database,
  items: PlaidItems,
  ledger: OverridableLedger,
  id: string,
  now: Date,
): Promise<UndoResult> => {
  if (id.startsWith(LINK_PREFIX)) return undoLinkSession(db, id, now);
  const runs = syncRuns(db);
  const run = await runs.get(id);
  if (!run) return { kind: "unknown_run" };
  if (run.undoneAt) return { kind: "undone" };
  if ((await runs.newest(run.itemId))?.id !== run.id) return { kind: "not_newest" };
  if (!(await tryLock(db, now))) return { kind: "sync_running" };
  try {
    const stamp = now.toISOString();
    const outcome = await ledger.undoSession(run.id, {
      allowSync: true,
      also: [items.rewound(run.itemId, run.cursorBefore, stamp), runs.undone(run.id, stamp)],
    });
    if (outcome.kind === "stale") return { kind: "nothing_restored", skipped: outcome.rows };
    const skipped = outcome.kind === "done" ? outcome.skipped : [];
    return {
      kind: "done",
      skipped,
      batchId: outcome.kind === "done" ? (outcome.batches[0]?.id ?? null) : null,
    };
  } finally {
    await unlock(db);
  }
};

export const resumeItem = async (items: PlaidItems, id: string, stamp: string) => {
  const item = await items.get(id);
  if (!item) return "unknown" as const;
  if (item.status !== "paused") return "not_paused" as const;
  await items.setStatus(id, "live", stamp);
  await items.requestSync(id, stamp);
  return "ok" as const;
};

export const repairItem = async (items: PlaidItems, id: string, stamp: string) => {
  if (!(await items.accessToken(id))) return false;
  await items.setError(id, null, stamp);
  await items.requestSync(id, stamp);
  return true;
};

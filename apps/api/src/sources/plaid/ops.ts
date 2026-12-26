import { type ChangeRow, WHOLE_RECORD } from "@finances/core";
import { closeQuietAlerts } from "../../checks/closing.ts";
import type { OverridableLedger } from "../../db/ledger.ts";
import { nameDropped } from "../../db/write/bank-removal.ts";
import { heldBlocker, undoHeld } from "./held-undo.ts";
import type { PlaidItems } from "./items.ts";
import { linkBlocker, linkLock, undoLink, withLinkLock } from "./link-drive.ts";
import { isLocked, tryLock, unlock } from "./locks.ts";
import { syncRuns } from "./runs.ts";
import { type Blocked, guardLost, lostWithRun, waitingAfter } from "./undo-blockers.ts";

const LINK_PREFIX = "link:";

export type UndoResult =
  | {
      kind: "done";
      skipped: ChangeRow[];
      batchId: string | null;
      dropped?: number;
      waiting?: number;
    }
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
  | ({ kind: "edited" } & Blocked);

const refusal = (
  found: "unknown" | "added_by_hand" | "linking" | { blocked: Blocked },
): Exclude<UndoResult, { kind: "done" | "nothing_restored" }> => {
  if (found === "unknown") return { kind: "unknown_run" };
  if (typeof found === "string") return { kind: found };
  return { kind: "edited", ...found.blocked };
};

const sessionUndone = async (db: D1Database, session: string, itemId: string) =>
  (
    await db
      .prepare(
        `SELECT MIN(undone_by IS NOT NULL) AS undone FROM change_batches
         WHERE session_id = ?1 AND undoes IS NULL
           AND NOT EXISTS (SELECT 1 FROM plaid_items WHERE item_id = ?2 AND status = 'linking')`,
      )
      .bind(session, itemId)
      .first<{ undone: number | null }>()
  )?.undone === 1;

export const linkUndoRefusal = async (
  db: D1Database,
  id: string,
  now: Date,
  drop = 0,
): Promise<Exclude<UndoResult, { kind: "done" | "nothing_restored" }> | null> => {
  const [, itemId = "", held] = id.split(":");
  if (await isLocked(db, now)) return { kind: "sync_running" };
  if (await isLocked(db, now, linkLock(itemId))) return { kind: "linking" };
  if (await sessionUndone(db, id, itemId)) return { kind: "undone" };
  const found = held
    ? await heldBlocker(db, itemId, id, drop)
    : await linkBlocker(db, itemId, drop);
  return found ? refusal(found) : null;
};

/** The rows the undo itself says it will take away, as a JSON list. */
const goingWith = async (ledger: OverridableLedger, run: string) => {
  const plan = await ledger.undoSession(run, { allowSync: true, dryRun: true });
  const gone = plan.kind === "preview" ? plan.rows : [];
  return JSON.stringify(
    gone
      .filter(
        (r) =>
          r.field === WHOLE_RECORD &&
          r.after === null &&
          "account_id" in Object(r.before) &&
          r.entity === "transaction",
      )
      .map((r) => r.entityId),
  );
};

const undoLinkSession = async (
  db: D1Database,
  id: string,
  now: Date,
  drop: number,
): Promise<UndoResult> => {
  const [, itemId = "", held] = id.split(":");
  const found = await db
    .prepare("SELECT 1 FROM plaid_items WHERE item_id = ?")
    .bind(itemId)
    .first();
  if (!found) return { kind: "unknown_item" } as const;
  if (!(await tryLock(db, now))) return { kind: "sync_running" } as const;
  try {
    const stamp = now.toISOString();
    const undone = await withLinkLock(db, itemId, now, async () =>
      held ? undoHeld(db, itemId, id, stamp, null, drop) : undoLink(db, itemId, stamp, null, drop),
    );
    if (!undone) return { kind: "linking" };
    if (typeof undone === "string") return refusal(undone);
    if (undone.blocked) return refusal({ blocked: undone.blocked });
    return { kind: "done", ...undone, batchId: null };
  } finally {
    await unlock(db);
  }
};

export const runUndoRefusal = async (
  db: D1Database,
  ledger: OverridableLedger,
  run: string,
  drop = 0,
) => {
  const { blocked } = await lostWithRun(db, run, await goingWith(ledger, run), drop);
  return blocked ? refusal({ blocked }) : null;
};

const standing = async (db: D1Database, id: string) => {
  const runs = syncRuns(db);
  const run = await runs.get(id);
  if (!run) return { kind: "unknown_run" } as const;
  if (run.undoneAt) return { kind: "undone" } as const;
  if ((await runs.newest(run.itemId))?.id !== run.id) return { kind: "not_newest" } as const;
  return { kind: "standing", run } as const;
};

export const previewRunUndo = async (
  db: D1Database,
  ledger: OverridableLedger,
  id: string,
  now: Date,
) => {
  if (id.startsWith(LINK_PREFIX)) return linkUndoRefusal(db, id, now);
  const found = await standing(db, id);
  if (found.kind !== "standing") return found;
  if (await isLocked(db, now)) return { kind: "sync_running" } as const;
  return runUndoRefusal(db, ledger, id);
};

export const undoRun = async (
  db: D1Database,
  items: PlaidItems,
  ledger: OverridableLedger,
  id: string,
  now: Date,
  drop = 0,
): Promise<UndoResult> => {
  if (id.startsWith(LINK_PREFIX)) return undoLinkSession(db, id, now, drop);
  const found = await standing(db, id);
  if (found.kind !== "standing") return found;
  const { run } = found;
  const runs = syncRuns(db);
  if (!(await tryLock(db, now))) return { kind: "sync_running" };
  try {
    const stamp = now.toISOString();
    const going = await goingWith(ledger, run.id);
    const { blocked, dropped } = await lostWithRun(db, run.id, going, drop);
    if (blocked) return { kind: "edited", ...blocked };
    const waiting = await waitingAfter(db, going);
    const outcome = await ledger.undoSession(run.id, {
      allowSync: true,
      first: [guardLost(db, run.id, going, drop)],
      also: [
        items.rewound(run.itemId, run.cursorBefore, stamp),
        closeQuietAlerts(db),
        runs.undone(run.id, stamp),
        ...nameDropped(db, dropped),
      ],
    });
    if (outcome.kind === "stale") {
      const late = await lostWithRun(db, run.id, await goingWith(ledger, run.id), drop);
      if (late.blocked) return { kind: "edited", ...late.blocked };
    }
    if (outcome.kind === "stale") return { kind: "nothing_restored", skipped: outcome.rows };
    const skipped = outcome.kind === "done" ? outcome.skipped : [];
    return {
      kind: "done",
      skipped,
      ...(dropped && { dropped }),
      ...(waiting && { waiting }),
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

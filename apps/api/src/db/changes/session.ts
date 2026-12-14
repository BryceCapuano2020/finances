import type { ChangeBatch, ChangeRow } from "@finances/core";
import type { ChangeLog } from "./capture.ts";
import { type UndoOptions, undoChange } from "./undo.ts";

export type SessionUndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "done"; batches: ChangeBatch[]; skipped: ChangeRow[] };

const sessionBatches = async (db: D1Database, sessionId: string) =>
  (
    await db
      .prepare("SELECT id FROM change_batches WHERE session_id = ? ORDER BY seq DESC")
      .bind(sessionId)
      .all<{ id: string }>()
  ).results.map((b) => b.id);

export const undoSession = async (
  db: D1Database,
  log: ChangeLog,
  sessionId: string,
  options: UndoOptions = {},
): Promise<SessionUndoOutcome> => {
  const ids = await sessionBatches(db, sessionId);
  if (!ids.length) return { kind: "missing" };
  const batches: ChangeBatch[] = [];
  const skipped: ChangeRow[] = [];
  for (const id of ids) {
    const outcome = await undoChange(db, log, id, false, options);
    if (outcome.kind === "sync") return { kind: "sync" };
    if (outcome.kind === "done") {
      batches.push(outcome.batch);
      skipped.push(...outcome.skipped);
    }
    if (outcome.kind === "stale") skipped.push(...outcome.rows);
  }
  if (batches.length) return { kind: "done", batches, skipped };
  return skipped.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
};

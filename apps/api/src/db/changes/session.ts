import type { ChangeBatch, ChangeRow } from "@finances/core";
import type { ChangeLog } from "./capture.ts";
import { changeBatch } from "./read.ts";
import { type Overlay, planUndo, type UndoOptions, type UndoPlan, undoStatements } from "./undo.ts";

export type SessionUndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "done"; batches: ChangeBatch[]; skipped: ChangeRow[] };

export interface SessionUndoOptions extends UndoOptions {
  /** Written in the same D1 batch as the undo, so both land or neither does. */
  also?: D1PreparedStatement[];
}

const sessionBatches = async (db: D1Database, sessionId: string) =>
  (
    await db
      .prepare("SELECT id FROM change_batches WHERE session_id = ? ORDER BY seq DESC")
      .bind(sessionId)
      .all<{ id: string }>()
  ).results.map((b) => b.id);

/** Undoes every batch of a session, newest first, in one atomic D1 batch. */
export const undoSession = async (
  db: D1Database,
  log: ChangeLog,
  sessionId: string,
  { also = [], ...options }: SessionUndoOptions = {},
): Promise<SessionUndoOutcome> => {
  const ids = await sessionBatches(db, sessionId);
  const overlay: Overlay = new Map();
  const plans: UndoPlan[] = [];
  const skipped: ChangeRow[] = [];
  for (const id of ids) {
    const planned = await planUndo(db, id, options, overlay);
    if (planned.kind === "sync") return { kind: "sync" };
    if (planned.kind === "stale") skipped.push(...planned.rows);
    if (planned.kind === "plan") {
      plans.push(planned.plan);
      skipped.push(...planned.plan.skipped);
    }
  }
  const undoIds = plans.map(() => crypto.randomUUID());
  const statements = [
    ...plans.flatMap((plan, i) => undoStatements(db, log, plan, undoIds[i] ?? "")),
    ...also,
  ];
  if (statements.length) await db.batch(statements);
  if (!ids.length) return { kind: "missing" };
  const batches = (await Promise.all(undoIds.map((id) => changeBatch(db, id)))).filter(
    (b): b is ChangeBatch => b !== null,
  );
  if (batches.length) return { kind: "done", batches, skipped };
  return skipped.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
};

import { type ChangeBatch, type ChangeRow, inverseRows, netOutSession } from "@finances/core";
import { keptThroughUndo, type OpenMonth } from "../write/budget.ts";
import type { ChangeLog } from "./capture.ts";
import { changeBatch, toChangeRows } from "./read.ts";
import {
  type LoggedWrites,
  type Overlay,
  planUndo,
  type UndoOptions,
  type UndoPlan,
  undoStatements,
} from "./undo.ts";

export type SessionUndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "preview"; rows: ChangeRow[]; skipped: ChangeRow[] }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "done"; batches: ChangeBatch[]; skipped: ChangeRow[] };

export interface SessionUndoOptions extends UndoOptions {
  /** Written in the same D1 batch as the undo, so both land or neither does. */
  also?: D1PreparedStatement[];
  /** Logged with the last undo of the session, so redoing it restores them. Written like `also` when nothing is undone. */
  logged?: LoggedWrites;
  /** Writes `also` even when every row of the session was stale. */
  alsoWhenStale?: boolean;
  /** Plans the whole session as one undo would, writes nothing and returns the rows it would restore. */
  dryRun?: boolean;
  /** Checked against every batch of the session, inside the write. A refusal reads as missing. */
  allowBatch?: (batch: ChangeBatch) => Promise<boolean>;
}

interface SessionRow {
  id: string;
  undoes: string | null;
  undone_by: string | null;
}

export const sessionBatches = async (db: D1Database, sessionId: string) =>
  (
    await db
      .prepare(
        "SELECT id, undoes, undone_by FROM change_batches WHERE session_id = ? ORDER BY seq DESC",
      )
      .bind(sessionId)
      .all<SessionRow>()
  ).results.map((b) => ({
    id: b.id,
    ...(b.undoes ? { undoes: b.undoes } : {}),
    ...(b.undone_by ? { undoneBy: b.undone_by } : {}),
  }));

/** Undoes every batch of the sessions, in the order given and newest first within each, in one atomic D1 batch. */
export const undoSession = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  sessionId: string | string[],
  {
    also = [],
    logged,
    alsoWhenStale = false,
    allowBatch,
    dryRun = false,
    ...options
  }: SessionUndoOptions = {},
): Promise<SessionUndoOutcome> => {
  const sessions = await Promise.all([sessionId].flat().map((id) => sessionBatches(db, id)));
  const all = sessions.flat();
  if (allowBatch) {
    const batches = await Promise.all(all.map((b) => changeBatch(db, b.id)));
    const allowed = await Promise.all(batches.map((b) => (b ? allowBatch(b) : true)));
    if (allowed.includes(false)) return { kind: "missing" };
  }
  const ids = sessions.flatMap((batches) => netOutSession(batches).map((b) => b.id));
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
  if (dryRun) {
    if (!all.length) return { kind: "missing" };
    if (!plans.length)
      return skipped.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
    return {
      kind: "preview",
      rows: plans.flatMap((p) => inverseRows({ ...p.batch, rows: p.fresh.flatMap(toChangeRows) })),
      skipped,
    };
  }
  const undoIds = plans.map(() => crypto.randomUUID());
  const nothingRestored = !plans.length && skipped.length > 0;
  const last = plans.length - 1;
  const unlogged = [...also, ...(plans.length ? [] : (logged?.statements ?? []))];
  const kept = await keptThroughUndo(
    db,
    plans.flatMap((p) => p.fresh),
    openMonth,
  );
  const atEnd = {
    captures: [...kept.captures, ...(logged?.captures ?? [])],
    statements: [...kept.statements, ...(logged?.statements ?? [])],
  };
  const statements = [
    ...plans.flatMap((plan, i) =>
      undoStatements(db, log, plan, undoIds[i] ?? "", i === last ? atEnd : undefined),
    ),
    ...(nothingRestored && !alsoWhenStale ? [] : unlogged),
  ];
  if (statements.length) await db.batch(statements);
  if (!all.length) return { kind: "missing" };
  const batches = (await Promise.all(undoIds.map((id) => changeBatch(db, id)))).filter(
    (b): b is ChangeBatch => b !== null,
  );
  if (batches.length) return { kind: "done", batches, skipped };
  return skipped.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
};

import { type ChangeBatch, type ChangeRow, inverseRows, netOutSession } from "@finances/core";
import { type OpenMonth, writeDownBeforeUndo } from "../write/budget.ts";
import { ROW_CHANGED } from "../write/preview.ts";
import type { ChangeLog } from "./capture.ts";
import { guardedUndo, stopped, undoGuards } from "./guard.ts";
import { linkGuards } from "./links.ts";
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
  | { kind: "stale"; rows: ChangeRow[]; raced?: true; depends?: true; reason?: string }
  | { kind: "done"; batches: ChangeBatch[]; skipped: ChangeRow[] };

export interface SessionUndoOptions extends UndoOptions {
  /** Written after the checks and before anything is restored, in the same D1 batch. */
  first?: D1PreparedStatement[];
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
  given: SessionUndoOptions = {},
  attempt = 1,
): Promise<SessionUndoOutcome> => {
  const {
    first = [],
    also = [],
    logged,
    alsoWhenStale = false,
    allowBatch,
    dryRun = false,
    ...options
  } = given;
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
    const planned = await planUndo(db, id, options, overlay, ids);
    if (planned.kind === "sync") return { kind: "sync" };
    if (planned.kind === "stale" && planned.reason) return planned;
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
  const fresh = plans.flatMap((p) => p.fresh);
  const undoing = plans.map((p) => p.batch.id);
  const down = await writeDownBeforeUndo(
    db,
    openMonth,
    plans.map((p) => p.fresh),
    fresh,
  );
  const guards = plans.length ? await undoGuards(db, undoing, fresh) : [];
  const links = linkGuards(db, options.allowSync ? [] : fresh);
  const statements = [
    ...guards,
    ...links.before,
    ...first,
    ...down.statements,
    ...plans.flatMap((plan, i) =>
      undoStatements(db, log, plan, undoIds[i] ?? "", i === last ? logged : undefined),
    ),
    ...(nothingRestored && !alsoWhenStale ? [] : unlogged),
    ...links.after,
  ];
  const result = statements.length
    ? await guardedUndo(db, undoing, guards, () => db.batch(statements))
    : "written";
  const rollback = options.allowSync && (alsoWhenStale || !also.length);
  if (result !== "written" && rollback) {
    if (attempt === 3) throw new Error(ROW_CHANGED);
    return undoSession(db, log, openMonth, sessionId, given, attempt + 1);
  }
  if (result === "raced" || result === "depends")
    return stopped(result, fresh.flatMap(toChangeRows));
  if (!all.length) return { kind: "missing" };
  const batches = (await Promise.all(undoIds.map((id) => changeBatch(db, id)))).filter(
    (b): b is ChangeBatch => b !== null,
  );
  if (batches.length) return { kind: "done", batches, skipped };
  return skipped.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
};

import type { ChangeBatch, ChangeEntity, ChangeFilter } from "@finances/core";
import { type OpenMonth, openMonthOf } from "../write/budget.ts";
import { rollPlanStart } from "../write/plan-history.ts";
import type { ChangeLog } from "./capture.ts";
import { type GroupUndoOutcome, undoGroup } from "./group.ts";
import { objectChanges } from "./history.ts";
import { type ChangePage, changeBatch, changePage } from "./read.ts";
import { type LedgerRuns, ledgerRuns } from "./runs.ts";
import {
  type SessionUndoOptions,
  type SessionUndoOutcome,
  sessionBatches,
  undoSession,
} from "./session.ts";
import { type UndoOptions, type UndoOutcome, undoChange } from "./undo.ts";

export { byIds, byKey, type Capture, type ChangeLog, capture } from "./capture.ts";

export interface LedgerChanges extends LedgerRuns {
  changes(before: number | null, limit: number, filter?: ChangeFilter): Promise<ChangePage>;
  changeBatches(ids: string[]): Promise<ChangeBatch[]>;
  sessionBatches(sessionId: string): Promise<ChangeBatch[]>;
  undoChange(id: string, dryRun: boolean, options?: UndoOptions): Promise<UndoOutcome>;
  undoSession(
    sessionId: string | string[],
    options?: SessionUndoOptions,
  ): Promise<SessionUndoOutcome>;
  undoGroup(ids: string[], dryRun?: boolean): Promise<GroupUndoOutcome>;
  objectChanges(entity: ChangeEntity, id: string, limit: number): Promise<ChangeBatch[]>;
}

export const ledgerChanges = (
  db: D1Database,
  log: ChangeLog,
  connectionId: string | null = null,
  now: () => string = () => new Date().toISOString(),
  openMonth: OpenMonth = openMonthOf(now),
): LedgerChanges => ({
  ...ledgerRuns(db, connectionId, now),
  changes: (before, limit, filter) => changePage(db, before, limit, filter),
  changeBatches: async (ids) =>
    (await Promise.all(ids.map((id) => changeBatch(db, id)))).filter(
      (b): b is ChangeBatch => b !== null,
    ),
  sessionBatches: async (sessionId) =>
    (
      await Promise.all((await sessionBatches(db, sessionId)).map((b) => changeBatch(db, b.id)))
    ).filter((b): b is ChangeBatch => b !== null),
  undoChange: (id, dryRun, options) => undoChange(db, log, openMonth, id, dryRun, options),
  undoSession: (sessionId, options) => undoSession(db, log, openMonth, sessionId, options),
  undoGroup: (ids, dryRun) => undoGroup(db, log, openMonth, ids, dryRun),
  objectChanges: (entity, id, limit) => objectChanges(db, entity, id, limit),
});

export const pruneChanges = (db: D1Database, now: string) => {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  const at = cutoff.toISOString();
  return [
    rollPlanStart(db, at),
    db
      .prepare(
        "DELETE FROM change_rows WHERE batch_id IN (SELECT id FROM change_batches WHERE at < ?)",
      )
      .bind(at),
    db.prepare("DELETE FROM change_batches WHERE at < ?").bind(at),
    db
      .prepare(
        `DELETE FROM agent_runs WHERE started_at < ?
         AND id NOT IN (SELECT session_id FROM change_batches WHERE session_id IS NOT NULL)`,
      )
      .bind(at),
  ];
};

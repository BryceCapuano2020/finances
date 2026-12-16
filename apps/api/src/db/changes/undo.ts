import { type ChangeBatch, type ChangeRow, inverseRows, isStale } from "@finances/core";
import { byKeys, type ChangeLog } from "./capture.ts";
import { changeBatch, parseRecord, type StoredRow, storedRows, toChangeRows } from "./read.ts";
import { type Restore, restoreStatements } from "./restore.ts";
import { snapshotSql, storedKeys } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

export type UndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "preview"; rows: ChangeRow[]; skipped: ChangeRow[] }
  | { kind: "done"; batch: ChangeBatch; skipped: ChangeRow[] };

const tablesOf = (rows: StoredRow[]) => [...new Set(rows.map((r) => r.tbl))];

// Goals were scrapped: their change rows stay readable, and nothing restores or reads the table.
const RETIRED_TABLE = "goals";

const currentRecords = async (db: D1Database, batchId: string, rows: StoredRow[]) => {
  const current = new Map<string, string | null>();
  for (const table of tablesOf(rows).filter((t) => t !== RETIRED_TABLE)) {
    const def = tracked(table);
    const found = await db
      .prepare(
        `SELECT key_json, ${snapshotSql(def, storedKeys(def))} AS now_json FROM change_rows WHERE batch_id = ? AND tbl = ?`,
      )
      .bind(batchId, table)
      .all<{ key_json: string; now_json: string | null }>();
    for (const r of found.results) current.set(`${table}${r.key_json}`, r.now_json);
  }
  return current;
};

const keysOf = (rows: StoredRow[]) =>
  tablesOf(rows).map((table) =>
    byKeys(
      table,
      rows.filter((r) => r.tbl === table).map((r) => JSON.parse(r.key_json) as unknown[]),
    ),
  );

const toRestore = (r: StoredRow): Restore => ({
  table: r.tbl,
  key: JSON.parse(r.key_json),
  from: parseRecord(r.after_json),
  to: parseRecord(r.before_json),
});

const splitStale = async (db: D1Database, id: string) => {
  const rows = await storedRows(db, id);
  const current = await currentRecords(db, id, rows);
  const stale = (r: StoredRow) =>
    r.tbl === RETIRED_TABLE ||
    isStale(
      parseRecord(r.before_json),
      parseRecord(r.after_json),
      parseRecord(current.get(`${r.tbl}${r.key_json}`) ?? null),
    );
  return { fresh: rows.filter((r) => !stale(r)), skipped: rows.filter(stale) };
};

export interface UndoOptions {
  allowSync?: boolean;
}

const UNDOABLE_SYNC_SOURCE = "plaid";

const refusesSync = (batch: ChangeBatch, options: UndoOptions) =>
  batch.actor.kind === "sync" &&
  !(options.allowSync && batch.actor.source === UNDOABLE_SYNC_SOURCE);

export const undoChange = async (
  db: D1Database,
  log: ChangeLog,
  id: string,
  dryRun: boolean,
  options: UndoOptions = {},
): Promise<UndoOutcome> => {
  const batch = await changeBatch(db, id);
  if (!batch) return { kind: "missing" };
  if (refusesSync(batch, options)) return { kind: "sync" };
  if (batch.undoneBy) return { kind: "undone" };
  const { fresh, skipped } = await splitStale(db, id);
  const skippedRows = skipped.flatMap(toChangeRows);
  if (!fresh.length) return { kind: "stale", rows: skippedRows };
  if (dryRun)
    return {
      kind: "preview",
      rows: inverseRows({ ...batch, rows: fresh.flatMap(toChangeRows) }),
      skipped: skippedRows,
    };
  const undoId = crypto.randomUUID();
  await log.write(
    keysOf(fresh),
    [
      ...restoreStatements(db, fresh.map(toRestore)),
      db.prepare("UPDATE change_batches SET undone_by = ? WHERE id = ?").bind(undoId, id),
      db.prepare("UPDATE change_batches SET undone_by = NULL WHERE undone_by = ?").bind(id),
    ],
    { undoes: id, id: undoId },
  );
  const undone = await changeBatch(db, undoId);
  return undone ? { kind: "done", batch: undone, skipped: skippedRows } : { kind: "undone" };
};

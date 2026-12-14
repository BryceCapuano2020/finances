import { type ChangeBatch, type ChangeRow, inverseRows, isStale } from "@finances/core";
import { type ChangeLog, capture } from "./capture.ts";
import { changeBatch, parseRecord, type StoredRow, storedRows, toChangeRows } from "./read.ts";
import { type Restore, restoreStatements } from "./restore.ts";
import { snapshotSql, storedKeys } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

export type UndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "preview"; rows: ChangeRow[] }
  | { kind: "done"; batch: ChangeBatch };

const tablesOf = (rows: StoredRow[]) => [...new Set(rows.map((r) => r.tbl))];

const currentRecords = async (db: D1Database, batchId: string, rows: StoredRow[]) => {
  const current = new Map<string, string | null>();
  for (const table of tablesOf(rows)) {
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

const keysOf = (batchId: string, table: string) => {
  const columns = tracked(table).keys.map((_, i) => `json_extract(key_json, '$[${i}]') AS k${i}`);
  return capture(
    table,
    `SELECT ${columns.join(", ")} FROM change_rows WHERE batch_id = ? AND tbl = ?`,
    batchId,
    table,
  );
};

const toRestore = (r: StoredRow): Restore => ({
  table: r.tbl,
  key: JSON.parse(r.key_json),
  from: parseRecord(r.after_json),
  to: parseRecord(r.before_json),
});

export const undoChange = async (
  db: D1Database,
  log: ChangeLog,
  id: string,
  dryRun: boolean,
): Promise<UndoOutcome> => {
  const batch = await changeBatch(db, id);
  if (!batch) return { kind: "missing" };
  if (batch.actor.kind === "sync") return { kind: "sync" };
  if (batch.undoneBy) return { kind: "undone" };
  const rows = await storedRows(db, id);
  const current = await currentRecords(db, id, rows);
  const stale = rows.filter((r) =>
    isStale(
      parseRecord(r.before_json),
      parseRecord(r.after_json),
      parseRecord(current.get(`${r.tbl}${r.key_json}`) ?? null),
    ),
  );
  if (stale.length) return { kind: "stale", rows: stale.flatMap(toChangeRows) };
  if (dryRun) return { kind: "preview", rows: inverseRows(batch) };
  const undoId = crypto.randomUUID();
  await log.write(
    tablesOf(rows).map((t) => keysOf(id, t)),
    [
      ...restoreStatements(db, rows.map(toRestore)),
      db.prepare("UPDATE change_batches SET undone_by = ? WHERE id = ?").bind(undoId, id),
      db
        .prepare("UPDATE change_batches SET undone_by = NULL WHERE id = ? AND undone_by = ?")
        .bind(batch.undoes ?? null, id),
    ],
    { undoes: id, id: undoId },
  );
  const undone = await changeBatch(db, undoId);
  return undone ? { kind: "done", batch: undone } : { kind: "undone" };
};

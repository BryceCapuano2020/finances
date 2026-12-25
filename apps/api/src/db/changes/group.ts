import { type ChangeBatch, type ChangeRow, isStale } from "@finances/core";
import { type OpenMonth, writeDownBeforeUndo } from "../write/budget.ts";
import { byKeys, type ChangeLog } from "./capture.ts";
import { guardedUndo, stopped, undoGuards } from "./guard.ts";
import { linkGuards } from "./links.ts";
import { changedBetween, redoSplit, rewrittenBetween, withMergedLines } from "./merged-lines.ts";
import {
  changeBatch,
  parseRecord,
  readInFull,
  type StoredRow,
  storedRows,
  toChangeRows,
} from "./read.ts";
import { type Restore, restoreStatements } from "./restore.ts";
import { snapshotSql, storedKeys } from "./snapshot.ts";
import { tracked } from "./tracked.ts";
import { RETIRED_TABLE, withoutStranded } from "./undo.ts";
import {
  BROKEN,
  heldByMerge,
  inForce,
  mergeFirst,
  undoneMerge,
  writtenSince,
} from "./undo-checks.ts";

export type GroupUndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[]; raced?: true; depends?: true; reason?: string }
  | { kind: "preview"; rows: ChangeRow[]; skipped: ChangeRow[] }
  | { kind: "done"; batch: ChangeBatch; skipped: ChangeRow[] };

const ordered = async (db: D1Database, ids: string[]) =>
  (
    await db
      .prepare(
        "SELECT id, undone_by, actor_json FROM change_batches WHERE id IN (SELECT value FROM json_each(?)) ORDER BY seq",
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string; undone_by: string | null; actor_json: string }>()
  ).results;

const rowKey = (r: StoredRow) => `${r.tbl}${r.key_json}`;

const currentJson = async (db: D1Database, batchId: string, tbl: string) => {
  const def = tracked(tbl);
  const found = await db
    .prepare(
      `SELECT key_json, ${snapshotSql(def, storedKeys(def))} AS now_json FROM change_rows WHERE batch_id = ? AND tbl = ?`,
    )
    .bind(batchId, tbl)
    .all<{ key_json: string; now_json: string | null }>();
  return found.results.map((r) => [`${tbl}${r.key_json}`, r.now_json] as const);
};

const netRows = (batchRows: StoredRow[][]) => {
  const net = new Map<string, StoredRow>();
  for (const rows of batchRows)
    for (const row of rows) {
      const start = net.get(rowKey(row));
      net.set(rowKey(row), start ? { ...start, after_json: row.after_json } : row);
    }
  return [...net.values()];
};

export const undoGroup = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  requested: string[],
  dryRun = false,
): Promise<GroupUndoOutcome> => {
  const ids = [...new Set(requested)];
  const found = await ordered(db, ids);
  if (found.length !== ids.length) return { kind: "missing" };
  const newest = found.at(-1);
  if (!newest) return { kind: "missing" };
  if (found.some((b) => JSON.parse(b.actor_json).kind === "sync")) return { kind: "sync" };
  if (found.some((b) => b.undone_by)) return { kind: "undone" };
  const batchRows = await Promise.all(found.map((b) => storedRows(db, b.id)));
  const all = batchRows.flat();
  if (!readInFull(all)) return { kind: "stale", rows: all.flatMap(toChangeRows) };
  const current = new Map<string, string | null>();
  for (const [i, rows] of batchRows.entries())
    for (const tbl of new Set(rows.map((r) => r.tbl)))
      for (const [k, v] of await currentJson(db, found[i]?.id ?? "", tbl)) current.set(k, v);
  const splits = await Promise.all(batchRows.map((rows) => redoSplit(db, rows)));
  const restoring = batchRows.map((rows, i) => rows.filter((r) => !splits[i]?.moved.has(r)));
  const changed = netRows(restoring).filter((r) => r.before_json !== r.after_json);
  const taken = await writtenSince(db, batchRows.flat(), ids);
  const stale = (r: StoredRow) =>
    r.tbl === RETIRED_TABLE ||
    taken(r) ||
    isStale(
      parseRecord(r.before_json),
      parseRecord(r.after_json),
      parseRecord(current.get(rowKey(r)) ?? null),
    );
  const kept = withoutStranded(
    changed.filter((r) => !stale(r)),
    changed,
  );
  const skipped = changed.filter(stale).flatMap(toChangeRows);
  const outside = new Set(netRows(batchRows).filter(stale).map(rowKey));
  if (rewrittenBetween(restoring)) return { kind: "stale", rows: skipped, reason: BROKEN };
  if (
    splits.some((s) => s.typed.some((r) => outside.has(rowKey(r)))) ||
    (await changedBetween(db, ids, splits))
  )
    return { kind: "stale", rows: skipped };
  const held = await heldByMerge(db, changed.filter(stale), ids);
  if (held) return { kind: "stale", rows: skipped, reason: held };
  const merge = await undoneMerge(db, kept);
  if (merge) return { kind: "stale", rows: skipped, reason: await mergeFirst(db, merge) };
  const fresh = await withMergedLines(
    db,
    await inForce(
      db,
      kept.map((r) => ({ ...r, seen: current.get(rowKey(r)) ?? null })),
    ),
  );
  if (!fresh.length) return changed.length ? { kind: "stale", rows: skipped } : { kind: "undone" };
  if (dryRun)
    return {
      kind: "preview",
      rows: fresh.flatMap(toChangeRows).map((r) => ({ ...r, before: r.after, after: r.before })),
      skipped,
    };
  const skippedKeys = new Set(changed.filter(stale).map(rowKey));
  const restored = ids.filter((id) => {
    const rows = batchRows[found.findIndex((b) => b.id === id)] ?? [];
    return !rows.length || !rows.every((r) => skippedKeys.has(rowKey(r)));
  });
  const undoId = crypto.randomUUID();
  const restores: Restore[] = fresh.map((r) => ({
    table: r.tbl,
    key: JSON.parse(r.key_json),
    from: parseRecord(r.after_json),
    to: parseRecord(r.before_json),
  }));
  const tables = [...new Set(fresh.map((r) => r.tbl))];
  const down = await writeDownBeforeUndo(db, openMonth, batchRows, fresh);
  const guards = await undoGuards(db, ids, fresh);
  const links = linkGuards(db, fresh);
  const write = () =>
    log.write(
      [
        ...tables.map((t) =>
          byKeys(
            t,
            fresh.filter((r) => r.tbl === t).map((r) => JSON.parse(r.key_json) as unknown[]),
          ),
        ),
      ],
      [
        ...restoreStatements(db, restores),
        db
          .prepare(
            "UPDATE change_batches SET undone_by = ?1 WHERE id IN (SELECT value FROM json_each(?2)) AND undone_by IS NULL",
          )
          .bind(undoId, JSON.stringify(restored)),
        db
          .prepare(
            "UPDATE change_batches SET undone_by = NULL WHERE undone_by IN (SELECT value FROM json_each(?))",
          )
          .bind(JSON.stringify(restored)),
        ...links.after,
      ],
      {
        undoes: newest.id,
        targets: restored,
        id: undoId,
        first: [...guards, ...links.before, ...down.statements],
      },
    );
  const result = await guardedUndo(db, restored, guards, write);
  if (result === "raced" || result === "depends")
    return stopped(result, fresh.flatMap(toChangeRows));
  const made = await changeBatch(db, undoId);
  return made ? { kind: "done", batch: made, skipped } : { kind: "undone" };
};

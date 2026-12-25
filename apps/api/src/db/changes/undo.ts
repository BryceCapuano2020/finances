import {
  type ChangeBatch,
  type ChangeRow,
  inverseRows,
  isStale,
  TOMBSTONES_TABLE,
} from "@finances/core";
import { type OpenMonth, writeDownBeforeUndo } from "../write/budget.ts";
import { leftOutRecords } from "../write/plan-history.ts";
import { byKeys, type Capture, type ChangeLog, capture } from "./capture.ts";
import { guardedUndo, type SeenRow, stopped, undoGuards } from "./guard.ts";
import { linkGuards } from "./links.ts";
import { redoSplit, withMergedLines } from "./merged-lines.ts";
import { orphanedRows } from "./orphans.ts";
import {
  changeBatch,
  parseRecord,
  readInFull,
  type StoredRow,
  storedRows,
  toChangeRows,
} from "./read.ts";
import { type Restore, restoreStatements } from "./restore.ts";
import { forwardScheduleRefs } from "./schedule-refs.ts";
import { snapshotSql, storedKeys } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

export type UndoOutcome =
  | { kind: "missing" }
  | { kind: "sync" }
  | { kind: "undone" }
  | { kind: "stale"; rows: ChangeRow[]; raced?: true; depends?: true }
  | { kind: "preview"; rows: ChangeRow[]; skipped: ChangeRow[] }
  | { kind: "done"; batch: ChangeBatch; skipped: ChangeRow[] };

const tablesOf = (rows: StoredRow[]) => [...new Set(rows.map((r) => r.tbl))];

// Goals were scrapped: their change rows stay readable, and nothing restores or reads the table.
export const RETIRED_TABLE = "goals";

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

export type Overlay = Map<string, string | null>;

const rowKey = (r: StoredRow) => `${r.tbl}${r.key_json}`;

export const withoutStranded = (fresh: StoredRow[], all: StoredRow[]) => {
  const kept = new Set(fresh.map(rowKey));
  const stayed = new Set(
    all.filter((r) => r.tbl === "transactions" && !kept.has(rowKey(r))).map((r) => r.key_json),
  );
  return fresh.filter(
    (r) => r.tbl !== TOMBSTONES_TABLE || r.before_json === null || !stayed.has(r.key_json),
  );
};

const splitStale = async (db: D1Database, id: string, overlay: Overlay) => {
  const rows = await storedRows(db, id);
  if (!readInFull(rows)) return { fresh: [] as SeenRow[], skipped: rows };
  const current = await currentRecords(db, id, rows);
  const now = (r: StoredRow) =>
    overlay.has(rowKey(r)) ? overlay.get(rowKey(r)) : current.get(rowKey(r));
  const orphans = new Set(await orphanedRows(db, rows));
  const stale = (r: StoredRow) =>
    r.tbl === RETIRED_TABLE ||
    orphans.has(r) ||
    isStale(parseRecord(r.before_json), parseRecord(r.after_json), parseRecord(now(r) ?? null));
  const { typed, moved } = await redoSplit(db, rows);
  if (typed.some(stale)) return { fresh: [] as SeenRow[], skipped: rows.filter(stale) };
  const checked = rows.filter((r) => !moved.has(r));
  const kept: SeenRow[] = withoutStranded(
    checked.filter((r) => !stale(r)),
    rows,
  ).map((r) => ({ ...r, seen: current.get(rowKey(r)) ?? null }));
  const fresh = await withMergedLines(db, kept, overlay);
  return { fresh, skipped: checked.filter(stale) };
};

export interface UndoOptions {
  allowSync?: boolean;
}

const UNDOABLE_SYNC_SOURCE = "plaid";

const refusesSync = (batch: ChangeBatch, options: UndoOptions) =>
  batch.actor.kind === "sync" &&
  !(options.allowSync && batch.actor.source === UNDOABLE_SYNC_SOURCE);

export interface UndoPlan {
  batch: ChangeBatch;
  fresh: SeenRow[];
  skipped: ChangeRow[];
  leftOut: StoredRow[];
}

export type Planned =
  | { kind: "missing" | "sync" | "undone" }
  | { kind: "stale"; rows: ChangeRow[] }
  | { kind: "plan"; plan: UndoPlan };

/**
 * Reads what undoing one batch would restore. `overlay` holds rows that undos
 * planned earlier in the same write will restore, so they count as current.
 */
export const planUndo = async (
  db: D1Database,
  id: string,
  options: UndoOptions = {},
  overlay: Overlay = new Map(),
): Promise<Planned> => {
  const batch = await changeBatch(db, id);
  if (!batch) return { kind: "missing" };
  if (refusesSync(batch, options)) return { kind: "sync" };
  if (batch.undoneBy) return { kind: "undone" };
  const { fresh, skipped } = await splitStale(db, id, overlay);
  const skippedRows = skipped.flatMap(toChangeRows);
  if (!fresh.length) return { kind: "stale", rows: skippedRows };
  for (const r of fresh) overlay.set(rowKey(r), r.before_json);
  return { kind: "plan", plan: { batch, fresh, skipped: skippedRows, leftOut: skipped } };
};

const DEPENDENTS = [
  { table: "holdings", keys: "account_id AS k0, symbol AS k1" },
  { table: "account_balances", keys: "account_id AS k0, date AS k1" },
  { table: "investment_flows", keys: "plaid_id AS k0" },
  { table: "statement_imports", keys: "id AS k0" },
  { table: "kept_pending_edits", keys: "transaction_id AS k0" },
] as const;

const removedAccounts = (fresh: StoredRow[]) =>
  fresh
    .filter((r) => r.tbl === "accounts" && r.before_json === null)
    .map((r) => (JSON.parse(r.key_json) as string[])[0]);

const dependentsOf = (db: D1Database, fresh: StoredRow[]) => {
  const removed = removedAccounts(fresh);
  if (!removed.length) return { captures: [], deletes: [] };
  const ids = JSON.stringify(removed);
  const owned = "account_id IN (SELECT value FROM json_each(?))";
  return {
    captures: DEPENDENTS.map(({ table, keys }) =>
      capture(table, `SELECT ${keys} FROM ${table} WHERE ${owned}`, ids),
    ),
    deletes: [...DEPENDENTS, { table: "plaid_account_listings" }].map(({ table }) =>
      db.prepare(`DELETE FROM ${table} WHERE ${owned}`).bind(ids),
    ),
  };
};

export interface LoggedWrites {
  first?: D1PreparedStatement[];
  captures: Capture[];
  statements: D1PreparedStatement[];
}

const wholesLeft = (fresh: StoredRow[]): string[] => [
  ...new Set(
    fresh.flatMap((r) => {
      if (r.tbl !== "accounts") return [];
      const whole = parseRecord(r.after_json)?.part_of;
      return typeof whole === "string" && parseRecord(r.before_json)?.part_of !== whole
        ? [whole]
        : [];
    }),
  ),
];

const reopenedBy = (db: D1Database, fresh: StoredRow[]) => {
  const wholes = wholesLeft(fresh);
  if (!wholes.length) return { captures: [], statements: [] };
  return {
    captures: [
      byKeys(
        "accounts",
        wholes.map((id) => [id]),
      ),
    ],
    statements: [
      db
        .prepare(
          "UPDATE accounts SET closed_on = NULL WHERE id IN (SELECT value FROM json_each(?))",
        )
        .bind(JSON.stringify(wholes)),
    ],
  };
};

export const undoStatements = (
  db: D1Database,
  log: ChangeLog,
  { batch, fresh, leftOut }: UndoPlan,
  undoId: string,
  extra: LoggedWrites = { captures: [], statements: [] },
) => {
  const dependents = dependentsOf(db, fresh);
  const reopened = reopenedBy(db, fresh);
  return log.logged(
    [...keysOf(fresh), ...reopened.captures, ...dependents.captures, ...extra.captures],
    [
      ...dependents.deletes,
      ...restoreStatements(db, fresh.map(toRestore)),
      ...forwardScheduleRefs(db, batch.id),
      ...reopened.statements,
      ...leftOutRecords(db, undoId, leftOut),
      ...extra.statements,
      db.prepare("UPDATE change_batches SET undone_by = ? WHERE id = ?").bind(undoId, batch.id),
      db.prepare("UPDATE change_batches SET undone_by = NULL WHERE undone_by = ?").bind(batch.id),
    ],
    { undoes: batch.id, id: undoId, first: extra.first ?? [] },
  );
};

export const undoChange = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  id: string,
  dryRun: boolean,
  options: UndoOptions = {},
): Promise<UndoOutcome> => {
  const planned = await planUndo(db, id, options);
  if (planned.kind !== "plan") return planned;
  const { plan } = planned;
  if (dryRun)
    return {
      kind: "preview",
      rows: inverseRows({ ...plan.batch, rows: plan.fresh.flatMap(toChangeRows) }),
      skipped: plan.skipped,
    };
  const undoId = crypto.randomUUID();
  const down = await writeDownBeforeUndo(db, openMonth, [plan.fresh], plan.fresh);
  const guards = await undoGuards(db, [id], plan.fresh);
  const links = linkGuards(db, options.allowSync ? [] : plan.fresh);
  const first = [...guards, ...links.before, ...down.statements(undoId)];
  const extra = { first, captures: [], statements: links.after };
  const result = await guardedUndo(db, [id], guards, () =>
    db.batch(undoStatements(db, log, plan, undoId, extra)),
  );
  if (result === "raced" || result === "depends")
    return stopped(result, plan.fresh.flatMap(toChangeRows));
  const undone = await changeBatch(db, undoId);
  return undone ? { kind: "done", batch: undone, skipped: plan.skipped } : { kind: "undone" };
};

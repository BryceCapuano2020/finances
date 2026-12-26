import {
  type ChangeBatch,
  type ChangeFilter,
  type ChangeRecord,
  type ChangeRow,
  fieldRows,
  objectRows,
} from "@finances/core";
import { objectScope } from "./history.ts";
import { isTracked, tracked } from "./tracked.ts";

export interface StoredRow {
  batch_id: string;
  tbl: string;
  key_json: string;
  before_json: string | null;
  after_json: string | null;
  label: string | null;
  label_date: string | null;
  amount_cents?: number | null;
}

interface BatchRow {
  seq: number;
  id: string;
  at: string;
  actor_json: string;
  counts_json: string | null;
  undoes: string | null;
  undone_by: string | null;
  run_owner: string | null;
  connection_id: string | null;
  session_id: string | null;
  tool: string | null;
  summary: string | null;
  relink: number;
}

export const RELINK_SQL = `((b.session_id LIKE 'link:%' AND b.undone_by IS NOT NULL)
  OR (json_extract(COALESCE(
      (SELECT actor_json FROM change_batches WHERE id = b.undoes), b.actor_json), '$.kind') = 'sync'
    AND EXISTS (SELECT 1 FROM change_batches u JOIN change_batches t ON t.id = u.undoes
      WHERE u.at = b.at AND t.session_id LIKE 'link:%')))`;

const BATCHES = `SELECT b.*, COALESCE(${RELINK_SQL}, 0) AS relink FROM change_batches b`;

export const parseRecord = (json: string | null) =>
  json === null ? null : (JSON.parse(json) as ChangeRecord);

export const readInFull = (rows: StoredRow[]): boolean => rows.every((r) => isTracked(r.tbl));

export const toChangeRows = (row: StoredRow): ChangeRow[] => {
  if (!isTracked(row.tbl)) return [];
  const def = tracked(row.tbl);
  const entityId = `${def.prefix ?? ""}${(JSON.parse(row.key_json) as unknown[]).join("|")}`;
  const before = parseRecord(row.before_json);
  const after = parseRecord(row.after_json);
  const accountIds = [before, after].map((r) => (r?.account_id ?? null) as string | null);
  const extra = {
    ...(row.tbl === "schedule_entries" ? { accountIds } : {}),
    ...(row.label === null ? {} : { label: row.label }),
    ...(row.label_date === null ? {} : { date: row.label_date }),
    ...(row.amount_cents == null ? {} : { amountCents: row.amount_cents }),
  };
  return fieldRows(def.entity, entityId, before, after, def.partial).map((r) => ({
    ...r,
    ...extra,
  }));
};

export type RunNames = Map<string, { id: string; name: string }>;

const runNames = async (db: D1Database, sessionIds: (string | null)[]): Promise<RunNames> => {
  const ids = [...new Set(sessionIds.filter((id): id is string => id !== null))];
  if (!ids.length) return new Map();
  const found = await db
    .prepare("SELECT id, run_id, name FROM agent_runs WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .all<{ id: string; run_id: string; name: string }>();
  return new Map(found.results.map((r) => [r.id, { id: r.run_id, name: r.name }]));
};

const runField = (runs: RunNames, sessionId: string | null) => {
  const run = sessionId === null ? undefined : runs.get(sessionId);
  return run ? { run } : {};
};

const toBatch = (b: BatchRow, rows: StoredRow[], runs: RunNames = new Map()): ChangeBatch => ({
  id: b.id,
  at: b.at,
  actor: JSON.parse(b.actor_json),
  rows: rows.filter((r) => r.batch_id === b.id).flatMap(toChangeRows),
  ...(b.undone_by ? { undoneBy: b.undone_by } : {}),
  ...(b.run_owner ? { runOwner: b.run_owner } : {}),
  ...(b.undoes ? { undoes: b.undoes } : {}),
  ...(b.relink ? { relink: true as const } : {}),
  ...(b.counts_json ? { counts: JSON.parse(b.counts_json) } : {}),
  ...(b.connection_id ? { connectionId: b.connection_id } : {}),
  ...(b.session_id ? { sessionId: b.session_id } : {}),
  ...runField(runs, b.session_id),
  ...(b.tool ? { tool: b.tool } : {}),
  ...(b.summary ? { summary: b.summary } : {}),
});

export interface ChangePage {
  batches: ChangeBatch[];
  next: string | null;
}

export const storedRows = async (db: D1Database, batchId: string) =>
  (
    await db
      .prepare("SELECT * FROM change_rows WHERE batch_id = ? ORDER BY rowid")
      .bind(batchId)
      .all<StoredRow>()
  ).results;

export const changeBatch = async (db: D1Database, id: string) => {
  const b = await db.prepare(`${BATCHES} WHERE b.id = ?`).bind(id).first<BatchRow>();
  return b && toBatch(b, await storedRows(db, id), await runNames(db, [b.session_id]));
};

const APP_CONNECTION = "app";

const FILTERED = `${BATCHES} WHERE seq < ?1
  AND (?2 IS NULL OR (?2 = '${APP_CONNECTION}' AND connection_id IS NULL) OR connection_id = ?2)
  AND (?3 IS NULL OR tool = ?3)
  AND (?4 IS NULL OR session_id = ?4)
  AND (?5 IS NULL OR at >= ?5)
  AND (?6 IS NULL OR substr(at, 1, length(?6)) <= ?6)
  AND (?8 IS NULL OR (json_extract(actor_json, '$.kind') != 'sync' AND id IN (
    SELECT batch_id FROM change_rows
    WHERE tbl IN (SELECT value FROM json_each(?8))
      AND (?9 IS NULL OR key_json = ?9
        OR (tbl = 'budget_lines' AND json_extract(key_json, '$[1]') = ?11))
      AND (?10 IS NULL OR label = ?10))))
  ORDER BY seq DESC LIMIT ?7`;

export const changePage = async (
  db: D1Database,
  before: number | null,
  limit: number,
  filter: ChangeFilter = {},
): Promise<ChangePage> => {
  const { object } = filter;
  const scope = object ? objectScope(object) : null;
  const batches = (
    await db
      .prepare(FILTERED)
      .bind(
        before ?? Number.MAX_SAFE_INTEGER,
        filter.connection ?? null,
        filter.tool ?? null,
        filter.sessionId ?? null,
        filter.from ?? null,
        filter.to ?? null,
        limit,
        scope?.tables ?? null,
        scope?.key ?? null,
        scope?.label ?? null,
        scope?.planCategory ?? null,
      )
      .all<BatchRow>()
  ).results;
  const rows = (
    await db
      .prepare(
        "SELECT * FROM change_rows WHERE batch_id IN (SELECT value FROM json_each(?)) ORDER BY rowid",
      )
      .bind(JSON.stringify(batches.map((b) => b.id)))
      .all<StoredRow>()
  ).results;
  const last = batches.at(-1);
  const runs = await runNames(
    db,
    batches.map((b) => b.session_id),
  );
  const shown = batches.map((b) => toBatch(b, rows, runs));
  return {
    batches: object ? shown.map((b) => ({ ...b, rows: objectRows(b, object) })) : shown,
    next: batches.length === limit && last ? String(last.seq) : null,
  };
};

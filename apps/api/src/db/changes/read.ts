import { type ChangeBatch, type ChangeRecord, type ChangeRow, fieldRows } from "@finances/core";
import { tracked } from "./tracked.ts";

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
}

export const parseRecord = (json: string | null) =>
  json === null ? null : (JSON.parse(json) as ChangeRecord);

export const toChangeRows = (row: StoredRow): ChangeRow[] => {
  const def = tracked(row.tbl);
  const entityId = `${def.prefix ?? ""}${(JSON.parse(row.key_json) as unknown[]).join("|")}`;
  const extra = {
    ...(row.label === null ? {} : { label: row.label }),
    ...(row.label_date === null ? {} : { date: row.label_date }),
    ...(row.amount_cents == null ? {} : { amountCents: row.amount_cents }),
  };
  return fieldRows(
    def.entity,
    entityId,
    parseRecord(row.before_json),
    parseRecord(row.after_json),
    def.partial,
  ).map((r) => ({ ...r, ...extra }));
};

const toBatch = (b: BatchRow, rows: StoredRow[]): ChangeBatch => ({
  id: b.id,
  at: b.at,
  actor: JSON.parse(b.actor_json),
  rows: rows.filter((r) => r.batch_id === b.id).flatMap(toChangeRows),
  ...(b.undone_by ? { undoneBy: b.undone_by } : {}),
  ...(b.undoes ? { undoes: b.undoes } : {}),
  ...(b.counts_json ? { counts: JSON.parse(b.counts_json) } : {}),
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
  const b = await db
    .prepare("SELECT * FROM change_batches WHERE id = ?")
    .bind(id)
    .first<BatchRow>();
  return b && toBatch(b, await storedRows(db, id));
};

export const changePage = async (
  db: D1Database,
  before: number | null,
  limit: number,
): Promise<ChangePage> => {
  const batches = (
    await db
      .prepare("SELECT * FROM change_batches WHERE seq < ? ORDER BY seq DESC LIMIT ?")
      .bind(before ?? Number.MAX_SAFE_INTEGER, limit)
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
  return {
    batches: batches.map((b) => toBatch(b, rows)),
    next: batches.length === limit && last ? String(last.seq) : null,
  };
};

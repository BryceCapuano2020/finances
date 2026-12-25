import type { BudgetLine, IsoMonth } from "@finances/core";
import type { StoredRow } from "../changes/read.ts";

export const writeDownRecords = (
  db: D1Database,
  batchId: string,
  budget: BudgetLine[],
  written: BudgetLine[],
) => {
  const sources = [...new Set(budget.map((l) => l.month))].sort();
  const months = [...new Set(written.map((l) => l.month))].map((month) => [
    month,
    sources.filter((source) => source < month).at(-1),
  ]);
  if (!months.length) return [];
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO plan_write_downs (batch_id, month, source_month)
         SELECT ?1, value ->> 0, value ->> 1 FROM json_each(?2)
         WHERE NOT EXISTS (SELECT 1 FROM budget_lines WHERE month = value ->> 0)`,
      )
      .bind(batchId, JSON.stringify(months)),
  ];
};

export const leftOutRecords = (db: D1Database, undoId: string, skipped: StoredRow[]) => {
  const keys = skipped.filter((r) => r.tbl === "budget_lines").map((r) => JSON.parse(r.key_json));
  if (!keys.length) return [];
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO plan_left_out (batch_id, month, category_id)
         SELECT ?1, value ->> 0, value ->> 1 FROM json_each(?2)`,
      )
      .bind(undoId, JSON.stringify(keys)),
  ];
};

export const undoTargetRecords = (
  db: D1Database,
  undoId: string,
  targets: string[],
  rows: StoredRow[],
) =>
  rows.some((r) => r.tbl === "budget_lines")
    ? [
        db
          .prepare(
            "INSERT OR IGNORE INTO plan_undo_targets (batch_id, target_id) SELECT ?1, value FROM json_each(?2)",
          )
          .bind(undoId, JSON.stringify(targets)),
      ]
    : [];

const LINE = "json_array(month, category_id, planned_cents, rollover_cents)";

const LAST_PRUNED = "(SELECT MAX(seq) FROM change_batches WHERE at < ?1)";

export const ROLL_START = `INSERT OR REPLACE INTO plan_start (id, after_seq, lines_json)
  SELECT 1, ${LAST_PRUNED}, (
    WITH later AS (SELECT id, seq FROM change_batches WHERE seq > ${LAST_PRUNED}),
    written AS (
      SELECT month, MIN(later.seq) AS seq FROM plan_write_downs JOIN later ON later.id = batch_id
      GROUP BY month
    ),
    earliest AS (
      SELECT key_json, before_json, MIN(seq) AS seq FROM change_rows JOIN later ON later.id = batch_id
      WHERE tbl = 'budget_lines' GROUP BY key_json
    ),
    lines AS (
      SELECT month, category_id, planned_cents, rollover_cents FROM budget_lines
      WHERE json_array(month, category_id) NOT IN (SELECT key_json FROM earliest)
        AND month NOT IN (SELECT month FROM written)
      UNION ALL
      SELECT key_json ->> 0, key_json ->> 1, before_json ->> 'planned_cents', before_json ->> 'rollover_cents'
      FROM earliest LEFT JOIN written ON written.month = key_json ->> 0
      WHERE before_json IS NOT NULL AND (written.seq IS NULL OR earliest.seq < written.seq)
    )
    SELECT json_group_array(${LINE}) FROM lines
  )
  WHERE EXISTS (
    SELECT 1 FROM change_batches b
    WHERE b.at < ?1 AND +b.seq > COALESCE((SELECT after_seq FROM plan_start), 0)
      AND (EXISTS (SELECT 1 FROM change_rows r WHERE r.batch_id = b.id AND r.tbl = 'budget_lines')
        OR EXISTS (SELECT 1 FROM plan_write_downs w WHERE w.batch_id = b.id))
  )`;

export const rollPlanStart = (db: D1Database, cutoff: string) =>
  db.prepare(ROLL_START).bind(cutoff);

const MONTH_LINES = `(SELECT json_group_array(${LINE})
  FROM (SELECT * FROM budget_lines WHERE month = ?1 ORDER BY category_id))`;

export const monthSnapshot = async (db: D1Database, month: IsoMonth) =>
  db.prepare(`SELECT ${MONTH_LINES} AS lines`).bind(month).first<string>("lines");

export const startPlanAgainIfChanged = (db: D1Database, month: IsoMonth, was: string | null) =>
  db
    .prepare(
      `INSERT OR REPLACE INTO plan_start (id, after_seq, lines_json)
       SELECT 1, COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'change_batches'), 0),
         (SELECT json_group_array(${LINE}) FROM budget_lines)
       WHERE ?2 IS NOT ${MONTH_LINES}`,
    )
    .bind(month, was);

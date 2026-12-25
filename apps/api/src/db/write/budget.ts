import {
  addMonths,
  type BudgetLine,
  type IsoMonth,
  monthLines,
  monthOf,
  type Op,
  todayIso,
  wholePlanOps,
  writtenDown,
} from "@finances/core";
import type { ChangeLog } from "../changes/capture.ts";
import type { StoredRow } from "../changes/read.ts";
import { type BudgetLineRow, toBudgetLine } from "../ledger-rows.ts";
import { writeDownRecords } from "./plan-history.ts";
import { at, opCaptures, opStatements } from "./sql.ts";

export type OpenMonth = () => IsoMonth;

export const openMonthOf =
  (now: () => string, timeZone?: string): OpenMonth =>
  () =>
    monthOf(todayIso(new Date(now()), timeZone));

const NEEDED = `SELECT * FROM budget_lines
  WHERE month >= COALESCE((SELECT MAX(month) FROM budget_lines WHERE month < ?1), ?1)
    AND month <= ?2`;

export const budgetLines = async (db: D1Database, months: IsoMonth[], openMonth: IsoMonth) => {
  const sorted = [...months].sort();
  const [from] = sorted;
  if (!from) return [];
  const to = [openMonth, ...sorted].sort().at(-1);
  const found = await db.prepare(NEEDED).bind(from, to).all<BudgetLineRow>();
  return found.results.map(toBudgetLine);
};

export const planMonths = (rows: { table: string; key: Record<string, unknown> }[]) =>
  rows.filter((r) => r.table === "budget_lines").map((r) => String(r.key.month));

const writeOnce = (db: D1Database, month: IsoMonth, lines: BudgetLine[]) =>
  db
    .prepare(
      `INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents, source)
       SELECT ?1, ${at(0)}, ${at(1)}, ${at(2)}, NULL FROM json_each(?2)
       WHERE NOT EXISTS (SELECT 1 FROM budget_lines WHERE month = ?1)`,
    )
    .bind(month, JSON.stringify(lines.map((l) => [l.categoryId, l.plannedCents, l.rolloverCents])));

const KEEP_PLANNED = `INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents, source)
  SELECT ?1, ?2, 0, ?3, NULL
  WHERE NOT EXISTS (SELECT 1 FROM budget_lines WHERE month = ?1)
    AND EXISTS (SELECT 1 FROM budget_lines WHERE month <= ?4)`;

const keepPlanned = (db: D1Database, ops: Op[], budget: BudgetLine[]) => {
  const cleared = ops.filter((op) => op.kind === "delete" && op.table === "budget_lines");
  return [...new Set(planMonths(cleared))].map((month) => {
    const category = String(cleared.find((op) => op.key.month === month)?.key.category_id);
    const line = monthLines(budget, month).find((l) => l.categoryId === category);
    return db
      .prepare(KEEP_PLANNED)
      .bind(month, category, line?.rolloverCents ?? 0, addMonths(month, -1));
  });
};

export const editStatements = (db: D1Database, ops: Op[], budget: BudgetLine[]) => [
  ...opStatements(db, ops),
  ...keepPlanned(db, ops, budget),
];

export const writeDown = (
  db: D1Database,
  budget: BudgetLine[],
  months: IsoMonth[],
  openMonth: IsoMonth,
  restores: (line: BudgetLine) => boolean = () => false,
) => {
  const lines = writtenDown(budget, months, openMonth).filter((l) => !restores(l));
  const statements = (batchId: string) => [
    ...writeDownRecords(db, batchId, budget, lines),
    ...[...new Set(lines.map((l) => l.month))].map((month) =>
      writeOnce(
        db,
        month,
        lines.filter((l) => l.month === month),
      ),
    ),
  ];
  return { lines, statements };
};

const emptied = async (db: D1Database, restored: StoredRow[]) => {
  const removed = restored
    .filter((r) => r.tbl === "categories" && !r.before_json)
    .map((r) => (JSON.parse(r.key_json) as [string])[0]);
  if (!removed.length) return new Set<string>();
  const { results } = await db
    .prepare("SELECT into_id FROM category_merges")
    .all<{ into_id: string }>();
  const merged = new Set(results.map((r) => r.into_id));
  return new Set(removed.filter((id) => !merged.has(id)));
};

export const writeDownBeforeUndo = async (
  db: D1Database,
  openMonth: OpenMonth,
  batches: StoredRow[][],
  restored: StoredRow[],
) => {
  const months = batches
    .filter((rows) => !rows.some((r) => r.tbl === "category_merges"))
    .flat()
    .filter((r) => r.tbl === "budget_lines")
    .map((r) => (JSON.parse(r.key_json) as [IsoMonth])[0]);
  const open = openMonth();
  const restoring = new Set(
    restored.filter((r) => r.tbl === "budget_lines" && r.before_json).map((r) => r.key_json),
  );
  const budget = await budgetLines(db, months, open);
  const gone = await emptied(db, restored);
  const dropped = (l: BudgetLine) =>
    gone.has(l.categoryId) && !budget.some((b) => b.month < l.month && !gone.has(b.categoryId));
  return writeDown(
    db,
    budget,
    months,
    open,
    (l) => dropped(l) || restoring.has(JSON.stringify([l.month, l.categoryId])),
  );
};

export const writePlan = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  planned: Op[],
) => {
  const open = openMonth();
  const budget = await budgetLines(db, planMonths(planned), open);
  const ops = wholePlanOps(planned, budget);
  if (!ops.length) return false;
  const down = writeDown(db, budget, planMonths(ops), open);
  const id = log.callBatch ?? crypto.randomUUID();
  await log.write(opCaptures(ops), editStatements(db, ops, budget), {
    id,
    first: down.statements(id),
  });
  return true;
};

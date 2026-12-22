import {
  addMonths,
  type BudgetLine,
  type IsoMonth,
  KEPT_SOURCE,
  keptPlan,
  monthOf,
  type Op,
  planUpsert,
  todayIso,
  wholePlanOps,
} from "@finances/core";
import type { ChangeLog } from "../changes/capture.ts";
import { type BudgetLineRow, toBudgetLine } from "../ledger-rows.ts";
import { opCaptures, opStatements } from "./sql.ts";

export type OpenMonth = () => IsoMonth;

export const openMonthOf =
  (now: () => string, timeZone?: string): OpenMonth =>
  () =>
    monthOf(todayIso(new Date(now()), timeZone));

const NEEDED = `WITH wanted(month) AS (SELECT value FROM json_each(?1))
  SELECT * FROM budget_lines WHERE month IN (SELECT month FROM wanted)
    OR month IN (SELECT (SELECT MAX(month) FROM budget_lines WHERE month < wanted.month) FROM wanted)`;

export const budgetLines = async (db: D1Database, months: IsoMonth[]) => {
  if (!months.length) return [];
  const wanted = JSON.stringify([...new Set(months.flatMap((m) => [m, addMonths(m, 1)]))]);
  const found = await db.prepare(NEEDED).bind(wanted).all<BudgetLineRow>();
  return found.results.map(toBudgetLine);
};

export const planMonths = (rows: { table: string; key: Record<string, unknown> }[]) =>
  rows.filter((r) => r.table === "budget_lines").map((r) => String(r.key.month));

export const writePlan = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  planned: Op[],
) => {
  const ops = wholePlanOps(planned, await budgetLines(db, planMonths(planned)), openMonth());
  if (ops.length) await log.write(opCaptures(ops), opStatements(db, ops));
  return ops.length > 0;
};

export interface RestoredRow {
  tbl: string;
  key_json: string;
  before_json: string | null;
  after_json: string | null;
}

interface Stored {
  source?: string | null;
  planned_cents: number;
  rollover_cents: number;
}

const stored = (json: string | null) => (json === null ? null : (JSON.parse(json) as Stored));

const isKept = (json: string | null) => json === null || stored(json)?.source === KEPT_SOURCE;

const lineKey = (l: BudgetLine) => `${l.month}|${l.categoryId}`;

const restoredPlan = (before: BudgetLine[], rows: RestoredRow[]) => {
  const after = new Map(before.map((l) => [lineKey(l), l]));
  const edited: IsoMonth[] = [];
  for (const row of rows) {
    const [month, categoryId] = JSON.parse(row.key_json) as [IsoMonth, string];
    const line = stored(row.before_json);
    if (line)
      after.set(`${month}|${categoryId}`, {
        month,
        categoryId,
        plannedCents: line.planned_cents,
        rolloverCents: line.rollover_cents,
      });
    else after.delete(`${month}|${categoryId}`);
    if (!(isKept(row.before_json) && isKept(row.after_json))) edited.push(month);
  }
  return { after: [...after.values()], edited };
};

export const keptThroughUndo = async (
  db: D1Database,
  restored: RestoredRow[],
  openMonth: OpenMonth,
) => {
  const rows = restored.filter((r) => r.tbl === "budget_lines");
  if (!rows.length || restored.some((r) => r.tbl === "category_merges"))
    return { captures: [], statements: [] };
  const before = await budgetLines(
    db,
    rows.map((r) => (JSON.parse(r.key_json) as [IsoMonth])[0]),
  );
  const { after, edited } = restoredPlan(before, rows);
  const kept = keptPlan(before, after, edited, openMonth());
  const months = new Set(kept.map((l) => l.month));
  const keys = new Set(kept.map(lineKey));
  const ops: Op[] = [
    ...after
      .filter((l) => months.has(l.month) && !keys.has(lineKey(l)))
      .map(
        (l): Op => ({
          kind: "delete",
          table: "budget_lines",
          key: { month: l.month, category_id: l.categoryId },
        }),
      ),
    ...kept.map((l) => planUpsert(l, KEPT_SOURCE)),
  ];
  return { captures: opCaptures(ops), statements: opStatements(db, ops) };
};

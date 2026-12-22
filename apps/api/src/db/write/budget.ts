import {
  type BudgetLine,
  type IsoMonth,
  monthOf,
  type Op,
  planUpsert,
  todayIso,
  wholePlanOps,
  writtenDown,
} from "@finances/core";
import type { ChangeLog } from "../changes/capture.ts";
import type { StoredRow } from "../changes/read.ts";
import { type BudgetLineRow, toBudgetLine } from "../ledger-rows.ts";
import { opCaptures, opStatements } from "./sql.ts";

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

export const writeDown = async (db: D1Database, openMonth: OpenMonth, months: IsoMonth[]) => {
  const open = openMonth();
  const lines = writtenDown(await budgetLines(db, months, open), months, open);
  return { lines, statements: opStatements(db, lines.map(planUpsert)) };
};

export const writeDownBeforeUndo = (db: D1Database, openMonth: OpenMonth, batches: StoredRow[][]) =>
  writeDown(
    db,
    openMonth,
    batches
      .filter((rows) => !rows.some((r) => r.tbl === "category_merges"))
      .flat()
      .filter((r) => r.tbl === "budget_lines")
      .map((r) => (JSON.parse(r.key_json) as [IsoMonth])[0]),
  );

export const writePlan = async (
  db: D1Database,
  log: ChangeLog,
  openMonth: OpenMonth,
  planned: Op[],
) => {
  const budget: BudgetLine[] = await budgetLines(db, planMonths(planned), openMonth());
  const ops = wholePlanOps(planned, budget);
  if (!ops.length) return false;
  const down = await writeDown(db, openMonth, planMonths(ops));
  await log.write(opCaptures(ops), opStatements(db, ops), { first: down.statements });
  return true;
};

import { editPlan, monthLines } from "../budget/month-lines.ts";
import type { ChangeRecord } from "../changes/types.ts";
import type { BudgetLine, IsoMonth } from "../domain.ts";
import type { Op, RowRef } from "./types.ts";

const TABLE = "budget_lines";

const rowOf = (l: BudgetLine): ChangeRecord => ({
  planned_cents: l.plannedCents,
  rollover_cents: l.rolloverCents,
  source: null,
});

export const planUpsert = (l: BudgetLine): Op => ({
  kind: "upsert",
  table: TABLE,
  key: { month: l.month, category_id: l.categoryId },
  values: rowOf(l),
});

export const shownPlanRows = (
  refs: RowRef[],
  rows: (ChangeRecord | null)[],
  budget: BudgetLine[],
): (ChangeRecord | null)[] =>
  refs.map(({ table, key }, i) => {
    const row = rows[i] ?? null;
    if (row || table !== TABLE) return row;
    const line = monthLines(budget, String(key.month)).find(
      (l) => l.categoryId === key.category_id,
    );
    return line ? { ...key, ...rowOf(line) } : null;
  });

const monthOps = (ops: Op[], month: IsoMonth, budget: BudgetLine[]): Op[] => {
  const mine = new Map(ops.map((op) => [String(op.key.category_id), op]));
  const next = editPlan(
    budget,
    month,
    [...mine].map(([categoryId, op]) => ({
      categoryId,
      plannedCents: op.kind === "delete" ? null : Number(op.values.planned_cents),
    })),
  ).filter((l) => l.month === month);
  const shown = new Map(monthLines(budget, month).map((l) => [l.categoryId, l]));
  const kept = new Set(next.map((l) => l.categoryId));
  return [
    ...ops.filter((op) => {
      const id = String(op.key.category_id);
      return op.kind === "delete" && shown.has(id) && !kept.has(id);
    }),
    ...next
      .filter((l) => {
        const was = shown.get(l.categoryId);
        return was?.plannedCents !== l.plannedCents || was.rolloverCents !== l.rolloverCents;
      })
      .map(planUpsert),
  ];
};

export const wholePlanOps = (ops: Op[], budget: BudgetLine[]): Op[] => {
  const mine = ops.filter((op) => op.table === TABLE);
  const months = [...new Set(mine.map((op) => String(op.key.month)))];
  return [
    ...ops.filter((op) => op.table !== TABLE),
    ...months.flatMap((month) =>
      monthOps(
        mine.filter((op) => op.key.month === month),
        month,
        budget,
      ),
    ),
  ];
};

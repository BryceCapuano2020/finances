import { editPlan, keptPlan, monthLines } from "../budget/month-lines.ts";
import type { ChangeRecord } from "../changes/types.ts";
import type { BudgetLine, IsoMonth } from "../domain.ts";
import type { Op, RowRef } from "./types.ts";

const TABLE = "budget_lines";

export const KEPT_SOURCE = "kept";

const rowOf = (l: BudgetLine, source: string | null = null): ChangeRecord => ({
  planned_cents: l.plannedCents,
  rollover_cents: l.rolloverCents,
  source,
});

export const planUpsert = (l: BudgetLine, source: string | null = null): Op => ({
  kind: "upsert",
  table: TABLE,
  key: { month: l.month, category_id: l.categoryId },
  values: rowOf(l, source),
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
  const stored = new Set(budget.filter((l) => l.month === month).map((l) => l.categoryId));
  const kept = new Set(next.map((l) => l.categoryId));
  return [
    ...ops.filter((op) => {
      const id = String(op.key.category_id);
      return op.kind === "delete" && stored.has(id) && !kept.has(id);
    }),
    ...next
      .filter((l) => mine.has(l.categoryId) || !stored.has(l.categoryId))
      .map((l) => planUpsert(l)),
  ];
};

const lineKey = (month: unknown, categoryId: unknown) => `${month}|${categoryId}`;

const applied = (budget: BudgetLine[], ops: Op[]): BudgetLine[] => {
  const written = new Set(ops.map((op) => lineKey(op.key.month, op.key.category_id)));
  return [
    ...budget.filter((l) => !written.has(lineKey(l.month, l.categoryId))),
    ...ops.flatMap((op) =>
      op.kind === "delete"
        ? []
        : [
            {
              month: String(op.key.month),
              categoryId: String(op.key.category_id),
              plannedCents: Number(op.values.planned_cents),
              rolloverCents: Number(op.values.rollover_cents),
            },
          ],
    ),
  ];
};

export const wholePlanOps = (ops: Op[], budget: BudgetLine[], openMonth: IsoMonth): Op[] => {
  const mine = ops.filter((op) => op.table === TABLE);
  const byMonth = [...new Set(mine.map((op) => String(op.key.month)))].map((month) => ({
    month,
    ops: monthOps(
      mine.filter((op) => op.key.month === month),
      month,
      budget,
    ),
  }));
  const written = byMonth.flatMap((m) => m.ops);
  const edited = byMonth.filter((m) => m.ops.length).map((m) => m.month);
  const kept = written.length ? keptPlan(budget, applied(budget, written), edited, openMonth) : [];
  return [
    ...ops.filter((op) => op.table !== TABLE),
    ...written,
    ...kept.map((l) => planUpsert(l, KEPT_SOURCE)),
  ];
};

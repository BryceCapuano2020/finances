import type { Category, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { budgetFor } from "./for-month.ts";
import { categoryNormals } from "./normals.ts";
import { countedSpending, spentCents } from "./spend.ts";

const NEAR_LIMIT = 0.8;

export interface BudgetRow {
  categoryId: string;
  name: string;
  spentCents: number;
  plannedCents: number | null;
  leftCents: number | null;
  driftCents: number | null;
}

const rank = (row: BudgetRow, available: number): number => {
  if ((row.leftCents ?? 0) < 0) return 0;
  if ((row.driftCents ?? 0) > 0) return 1;
  if (row.plannedCents !== null && available > 0 && row.spentCents / available >= NEAR_LIMIT)
    return 2;
  return 3;
};

export const budgetRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BudgetRow[] => {
  const counted = countedSpending(snapshot, month);
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const drifts = new Map(
    categoryNormals({ ...snapshot, asOf: today }, month).map((n) => [n.categoryId, n.driftCents]),
  );
  const available = new Map<string, number>();
  const rows = snapshot.categories
    .filter((c: Category) => c.kind === "expense")
    .map((c): BudgetRow => {
      const line = lines.get(c.id);
      const spent = spentCents(counted.filter((t) => t.categoryId === c.id));
      const room = line ? line.plannedCents + line.rolloverCents : 0;
      available.set(c.id, room);
      return {
        categoryId: c.id,
        name: c.name,
        spentCents: spent,
        plannedCents: line ? line.plannedCents : null,
        leftCents: line ? room - spent : null,
        driftCents: line ? (drifts.get(c.id) ?? null) : null,
      };
    })
    .filter((r) => r.plannedCents !== null || r.spentCents > 0);
  const order = (r: BudgetRow): number => rank(r, available.get(r.categoryId) ?? 0);
  const ratio = (r: BudgetRow): number =>
    r.spentCents / Math.max(1, available.get(r.categoryId) ?? 0);
  return rows.sort((a, b) => {
    const group = order(a) - order(b);
    if (group !== 0) return group;
    if (order(a) === 0) return (a.leftCents ?? 0) - (b.leftCents ?? 0);
    if (order(a) === 1) return (b.driftCents ?? 0) - (a.driftCents ?? 0);
    if (order(a) === 2) return ratio(b) - ratio(a);
    return b.spentCents - a.spentCents;
  });
};

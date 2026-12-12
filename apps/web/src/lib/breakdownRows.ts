import type { BudgetRow, Category } from "@finances/core";

export type BarTone = "plain" | "warn" | "bad";

export interface BreakdownRow {
  id: string;
  name: string;
  group: string;
  spentCents: number;
  capCents: number | null;
  fillPct: number | null;
  tone: BarTone;
}

const NEAR = 0.8;

export const breakdownRows = (rows: BudgetRow[], categories: Category[]): BreakdownRow[] => {
  const groups = new Map(categories.map((c) => [c.id, c.group]));
  return rows.map((r): BreakdownRow => {
    const cap = r.plannedCents === null || r.leftCents === null ? 0 : r.spentCents + r.leftCents;
    const capCents = cap > 0 ? cap : null;
    const ratio = capCents === null ? null : r.spentCents / capCents;
    return {
      id: r.categoryId,
      name: r.name,
      group: groups.get(r.categoryId) ?? "",
      spentCents: r.spentCents,
      capCents,
      fillPct: ratio === null ? null : Math.min(1, ratio),
      tone: ratio === null || ratio < NEAR ? "plain" : ratio > 1 ? "bad" : "warn",
    };
  });
};

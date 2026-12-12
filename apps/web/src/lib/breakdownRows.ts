import type { BudgetRow } from "./budget.ts";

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

const rank = (tone: BarTone): number => (tone === "bad" ? 0 : tone === "warn" ? 1 : 2);

export const breakdownRows = (rows: BudgetRow[]): BreakdownRow[] =>
  rows
    .filter((r) => r.spentCents > 0 || r.plannedCents + r.rolloverCents > 0)
    .map((r): BreakdownRow => {
      const cap = r.plannedCents + r.rolloverCents;
      const capCents = cap > 0 ? cap : null;
      const ratio = capCents === null ? null : r.spentCents / capCents;
      const tone: BarTone = ratio === null || ratio < NEAR ? "plain" : ratio > 1 ? "bad" : "warn";
      return {
        id: r.category.id,
        name: r.category.name,
        group: r.category.group,
        spentCents: r.spentCents,
        capCents,
        fillPct: ratio === null ? null : Math.min(1, ratio),
        tone,
      };
    })
    .sort((a, b) => rank(a.tone) - rank(b.tone) || b.spentCents - a.spentCents);

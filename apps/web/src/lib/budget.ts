import type { BudgetLine, Category, IsoMonth, Transaction, Variability } from "@finances/core";
import { rowShown } from "./format.ts";
const rowsByKeyToShow = (m: Map<string, number>) =>
  new Map([...m].map(([k, v]) => [k, rowShown(v)]));

export type Tone = "good" | "warn" | "bad" | "accent";

interface BudgetRow {
  category: Category;
  plannedCents: number;
  rolloverCents: number;
  spentCents: number;
  shownSpentCents: number;
  availableCents: number;
  pct: number;
  tone: Tone;
}

export interface BudgetSection {
  key: Variability;
  label: string;
  rows: BudgetRow[];
  plannedCents: number;
  spentCents: number;
}

const SECTIONS: { key: Variability; label: string }[] = [
  { key: "fixed", label: "Fixed" },
  { key: "flexible", label: "Flexible" },
  { key: "non_monthly", label: "Non-monthly" },
];

const toneFor = (pct: number, key: Variability): Tone =>
  pct > 1 ? "bad" : key === "fixed" ? "accent" : pct >= 0.8 ? "warn" : "good";

const spentByCategory = (month: IsoMonth, transactions: Transaction[]): Map<string, number> => {
  const spent = new Map<string, number>();
  for (const t of transactions) {
    if (t.categoryId && t.date.startsWith(month)) {
      spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) - t.amountCents);
    }
  }
  return spent;
};

const shownSpentByCategory = (
  month: IsoMonth,
  transactions: Transaction[],
): Map<string, number> => {
  const spent = new Map<string, number>();
  for (const t of transactions) {
    if (t.date.startsWith(month)) {
      const id = t.categoryId ?? "";
      spent.set(id, (spent.get(id) ?? 0) - t.amountCents);
    }
  }
  return rowsByKeyToShow(spent);
};

export const movedToFlexible = (
  monthPlanned: boolean,
  hasPlan: boolean,
  spentCents: number,
): boolean => monthPlanned && !hasPlan && spentCents > 0;

const isBudgeted = (c: Category): boolean => !c.disabled && c.kind === "expense";

export const turnedOff = (categories: Category[], off: string[]): Category[] =>
  categories.filter((c) => isBudgeted(c) && off.includes(c.id));

export const budgetSections = (
  month: IsoMonth,
  categories: Category[],
  budget: BudgetLine[],
  transactions: Transaction[],
  { off, showUnused, keep }: { off: string[]; showUnused: boolean; keep?: Set<string> },
): BudgetSection[] => {
  const spent = spentByCategory(month, transactions);
  const shownSpent = shownSpentByCategory(month, transactions);
  const lines = new Map(budget.filter((l) => l.month === month).map((l) => [l.categoryId, l]));
  const planned = lines.size > 0;
  const variabilityOf = (c: Category): Variability | null =>
    c.variability === "fixed" && movedToFlexible(planned, lines.has(c.id), spent.get(c.id) ?? 0)
      ? "flexible"
      : c.variability;
  return SECTIONS.map(({ key, label }) => {
    const rows = categories
      .filter((c) => variabilityOf(c) === key && isBudgeted(c) && !off.includes(c.id))
      .map((category): BudgetRow => {
        const line = lines.get(category.id);
        const plannedCents = line?.plannedCents ?? 0;
        const rolloverCents = line?.rolloverCents ?? 0;
        const spentCents = spent.get(category.id) ?? 0;
        const cap = plannedCents + rolloverCents;
        const pct = cap > 0 ? spentCents / cap : spentCents > 0 ? 2 : 0;
        return {
          category,
          plannedCents,
          rolloverCents,
          spentCents,
          shownSpentCents: shownSpent.get(category.id) ?? 0,
          availableCents: cap - spentCents,
          pct,
          tone: toneFor(pct, key),
        };
      })
      .filter(
        (r) =>
          showUnused ||
          keep?.has(r.category.id) ||
          r.plannedCents + r.rolloverCents + r.spentCents !== 0,
      );
    return {
      key,
      label,
      rows,
      plannedCents: rows.reduce((s, r) => s + r.plannedCents + r.rolloverCents, 0),
      spentCents: rows.reduce((s, r) => s + r.spentCents, 0),
    };
  }).filter((s) => s.rows.length > 0);
};

export const plannedTotalCents = (...lists: BudgetLine[][]): number =>
  lists.flat().reduce((total, l) => total + l.plannedCents, 0);

export const fillEmpty = (existing: BudgetLine[], suggested: BudgetLine[]): BudgetLine[] => {
  const typed = new Set(existing.map((l) => l.categoryId));
  return suggested.filter((l) => !typed.has(l.categoryId));
};

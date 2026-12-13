import type { BudgetLine, Category, IsoMonth, Transaction, Variability } from "@finances/core";

export type Tone = "good" | "warn" | "bad" | "accent";

interface BudgetRow {
  category: Category;
  plannedCents: number;
  rolloverCents: number;
  spentCents: number;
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
  { key: "flexible", label: "Flex" },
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

const isBudgeted = (c: Category): boolean => !c.disabled && c.kind === "expense";

export const turnedOff = (categories: Category[], off: string[]): Category[] =>
  categories.filter((c) => isBudgeted(c) && off.includes(c.id));

export const fixedLeftCents = (sections: BudgetSection[]): number =>
  sections
    .filter((s) => s.key === "fixed")
    .flatMap((s) => s.rows)
    .reduce((total, r) => total + Math.max(0, r.availableCents), 0);

export const budgetSections = (
  month: IsoMonth,
  categories: Category[],
  budget: BudgetLine[],
  transactions: Transaction[],
  { off, showUnused }: { off: string[]; showUnused: boolean },
): BudgetSection[] => {
  const spent = spentByCategory(month, transactions);
  const lines = new Map(budget.filter((l) => l.month === month).map((l) => [l.categoryId, l]));
  const planned = lines.size > 0;
  const variabilityOf = (c: Category): Variability | null =>
    planned &&
    c.variability === "fixed" &&
    !lines.get(c.id)?.plannedCents &&
    (spent.get(c.id) ?? 0) > 0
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
          availableCents: cap - spentCents,
          pct,
          tone: toneFor(pct, key),
        };
      })
      .filter((r) => showUnused || r.plannedCents + r.rolloverCents + r.spentCents !== 0);
    return {
      key,
      label,
      rows,
      plannedCents: rows.reduce((s, r) => s + r.plannedCents + r.rolloverCents, 0),
      spentCents: rows.reduce((s, r) => s + r.spentCents, 0),
    };
  }).filter((s) => s.rows.length > 0);
};

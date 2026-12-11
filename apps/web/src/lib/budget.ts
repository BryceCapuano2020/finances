import type { BudgetLine, Category, IsoMonth, Transaction, Variability } from "@finances/core";

export type Tone = "good" | "warn" | "bad";

export interface BudgetRow {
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

export const toneFor = (pct: number): Tone => (pct > 1 ? "bad" : pct >= 0.8 ? "warn" : "good");

const spentByCategory = (month: IsoMonth, transactions: Transaction[]): Map<string, number> => {
  const spent = new Map<string, number>();
  for (const t of transactions) {
    if (t.categoryId && t.date.startsWith(month)) {
      spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) - t.amountCents);
    }
  }
  return spent;
};

export const budgetSections = (
  month: IsoMonth,
  categories: Category[],
  budget: BudgetLine[],
  transactions: Transaction[],
): BudgetSection[] => {
  const spent = spentByCategory(month, transactions);
  const lines = new Map(budget.filter((l) => l.month === month).map((l) => [l.categoryId, l]));
  return SECTIONS.map(({ key, label }) => {
    const rows = categories
      .filter((c) => c.variability === key && !c.disabled && c.kind === "expense")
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
          tone: toneFor(pct),
        };
      });
    return {
      key,
      label,
      rows,
      plannedCents: rows.reduce((s, r) => s + r.plannedCents + r.rolloverCents, 0),
      spentCents: rows.reduce((s, r) => s + r.spentCents, 0),
    };
  }).filter((s) => s.rows.length > 0);
};

export const flexLeft = (
  month: IsoMonth,
  categories: Category[],
  budget: BudgetLine[],
  transactions: Transaction[],
) => {
  const flex = budgetSections(month, categories, budget, transactions).find(
    (s) => s.key === "flexible",
  );
  const plannedCents = flex?.plannedCents ?? 0;
  const spentCents = flex?.spentCents ?? 0;
  const pct = plannedCents > 0 ? spentCents / plannedCents : 0;
  return {
    leftCents: plannedCents - spentCents,
    plannedCents,
    spentCents,
    pct,
    tone: toneFor(pct),
    rows: flex?.rows ?? [],
  };
};

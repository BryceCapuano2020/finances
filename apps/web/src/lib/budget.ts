import type { BudgetLine, Category } from "@finances/core";

export type Tone = "good" | "warn" | "bad" | "accent";

const isBudgeted = (c: Category): boolean => !c.disabled && c.kind === "expense";

export const turnedOff = (categories: Category[], off: string[]): Category[] =>
  categories.filter((c) => isBudgeted(c) && off.includes(c.id));

export const plannedTotalCents = (...lists: BudgetLine[][]): number =>
  lists.flat().reduce((total, l) => total + l.plannedCents, 0);

export const fillEmpty = (existing: BudgetLine[], suggested: BudgetLine[]): BudgetLine[] => {
  const typed = new Set(existing.map((l) => l.categoryId));
  return suggested.filter((l) => !typed.has(l.categoryId));
};

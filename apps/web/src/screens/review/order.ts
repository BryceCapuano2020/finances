import type { Category, CategoryKind } from "@finances/core";

const fits = (cents: number): CategoryKind[] =>
  cents < 0 ? ["expense", "income", "transfer"] : ["income", "expense", "transfer"];

export const pickerOrder = (
  categories: Category[],
  amountCents: number,
  suggestions: string[],
): Category[] => {
  const kinds = fits(amountCents);
  const rank = (c: Category): number => {
    const suggested = suggestions.indexOf(c.id);
    return suggested >= 0 ? suggested - suggestions.length : kinds.indexOf(c.kind);
  };
  return [...categories].sort((a, b) => rank(a) - rank(b));
};

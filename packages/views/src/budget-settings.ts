import type { BudgetSettings, Category, SinkingFund } from "@finances/core";

export const EMPTY_SETTINGS: BudgetSettings = {
  savingsTargetCents: 0,
  offCategoryIds: [],
  sinkingFunds: [],
};

export const toggleOff = (s: BudgetSettings, categoryId: string): BudgetSettings => ({
  ...s,
  offCategoryIds: s.offCategoryIds.includes(categoryId)
    ? s.offCategoryIds.filter((id) => id !== categoryId)
    : [...s.offCategoryIds, categoryId],
});

export const upsertFund = (s: BudgetSettings, fund: SinkingFund): BudgetSettings => ({
  ...s,
  sinkingFunds: s.sinkingFunds.some((f) => f.categoryId === fund.categoryId)
    ? s.sinkingFunds.map((f) => (f.categoryId === fund.categoryId ? fund : f))
    : [...s.sinkingFunds, fund],
});

export const removeFund = (s: BudgetSettings, categoryId: string): BudgetSettings => ({
  ...s,
  sinkingFunds: s.sinkingFunds.filter((f) => f.categoryId !== categoryId),
});

export const turnedOff = (categories: Category[], off: string[]): Category[] =>
  categories.filter((c) => !c.disabled && c.kind === "expense" && off.includes(c.id));

import { type BudgetSettings, formatSigned, type SinkingFund } from "@finances/core";

export const MAX_CAPS = 3;

export const EMPTY_SETTINGS: BudgetSettings = {
  savingsTargetCents: 0,
  cappedCategoryIds: [],
  sinkingFunds: [],
};

export const driftMarker = (driftCents: number | null): string =>
  driftCents === null ? "" : formatSigned(driftCents);

export const withTarget = (s: BudgetSettings, savingsTargetCents: number): BudgetSettings => ({
  ...s,
  savingsTargetCents,
});

export const toggleCap = (s: BudgetSettings, categoryId: string): BudgetSettings => {
  if (s.cappedCategoryIds.includes(categoryId)) {
    return { ...s, cappedCategoryIds: s.cappedCategoryIds.filter((id) => id !== categoryId) };
  }
  return s.cappedCategoryIds.length >= MAX_CAPS
    ? s
    : { ...s, cappedCategoryIds: [...s.cappedCategoryIds, categoryId] };
};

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

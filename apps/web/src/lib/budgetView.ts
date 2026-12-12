import { type BudgetSettings, formatPercent, type SinkingFund } from "@finances/core";

export const MAX_CAPS = 3;

export const EMPTY_SETTINGS: BudgetSettings = {
  savingsTargetCents: 0,
  cappedCategoryIds: [],
  sinkingFunds: [],
};
const USUAL_BAND = 0.01;

export const driftLabel = (drift: number | null): string => {
  if (drift === null) return "";
  if (Math.abs(drift) < USUAL_BAND) return "Usual";
  return `${formatPercent(Math.abs(drift), 0)} ${drift > 0 ? "above" : "below"} usual`;
};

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

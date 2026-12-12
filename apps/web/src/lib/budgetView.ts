import {
  type BudgetSettings,
  formatPercent,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  monthOf,
  type SinkingFund,
  type Variability,
} from "@finances/core";

export const MAX_CAPS = 3;

export const EMPTY_SETTINGS: BudgetSettings = {
  savingsTargetCents: 0,
  cappedCategoryIds: [],
  sinkingFunds: [],
};
const QUIET_BAND = 0.1;

export const driftLabel = (drift: number | null): string => {
  if (drift === null) return "";
  if (Math.abs(drift) < QUIET_BAND - 1e-9) return "";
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

export const usualDrift = ({
  today,
  month,
  variability,
  normalCents,
  spentCents,
}: {
  today: IsoDate;
  month: IsoMonth;
  variability: Variability | null;
  normalCents: number;
  spentCents: number;
}): number | null => {
  if (normalCents <= 0 || month > monthOf(today)) return null;
  if (month < monthOf(today)) return (spentCents - normalCents) / normalCents;
  if (variability === "fixed") {
    return spentCents === 0 ? null : (spentCents - normalCents) / normalCents;
  }
  const days = Number(monthEnd(month).slice(8, 10));
  const expected = (normalCents * Number(today.slice(8, 10))) / days;
  return (spentCents - expected) / expected;
};

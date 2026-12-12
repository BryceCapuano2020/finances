import type { CategoryKind, SourceName, Variability } from "@finances/core";

const LABELS: Record<SourceName, string> = {
  monarch: "Imported",
  plaid: "Plaid",
  snaptrade: "SnapTrade",
  detected: "Detected",
  manual: "Manual",
};

export const sourceLabel = (source: SourceName): string => LABELS[source];

const KINDS: Record<CategoryKind, string> = {
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
};

const VARIABILITY: Record<Variability, string> = {
  fixed: "Fixed",
  flexible: "Flex",
  non_monthly: "Non-monthly",
};

export const kindLabel = (kind: CategoryKind): string => KINDS[kind];

export const variabilityLabel = (variability: Variability | null): string =>
  variability ? VARIABILITY[variability] : "";

export const matchCountLabel = (n: number): string => `${n} ${n === 1 ? "match" : "matches"}`;

import type { Cents } from "../domain.ts";

export const dollars = (cents: Cents): string =>
  `$${Math.round(Math.abs(cents) / 100).toLocaleString("en-US")}`;

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
};

export const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

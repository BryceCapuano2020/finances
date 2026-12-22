import type { Cents } from "../domain.ts";

const size = Math.abs;

export const within = (cents: Cents, typical: Cents, percent: number): boolean =>
  size(size(cents) - size(typical)) * 100 <= size(typical) * percent;

export const SETTLES_PERCENT = 25;

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const high = sorted[middle] ?? 0;
  return sorted.length % 2 ? high : Math.round(((sorted[middle - 1] ?? 0) + high) / 2);
};

import type { Cents } from "../domain.ts";

const MARKET_MOVE = 0.05;

export const gapCents = (before: Cents, after: Cents): Cents =>
  before > 0 && before - after >= MARKET_MOVE * before ? before - after : 0;

export const fillGaps =
  (left: Cents) =>
  (arrived: Cents): Cents => {
    if (left <= 0 || arrived <= 0) return 0;
    const filled = arrived <= left * (1 + MARKET_MOVE) ? arrived : left;
    left = Math.max(0, left - filled);
    return filled;
  };

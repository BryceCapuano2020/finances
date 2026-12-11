import type { Cents } from "./domain.ts";

export const LLM_MONTHLY_CAP_CENTS: Cents = 2500;

export const remainingCents = (spent: Cents, cap: Cents = LLM_MONTHLY_CAP_CENTS): Cents =>
  Math.max(0, cap - spent);

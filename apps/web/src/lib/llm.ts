import { type Tone, toneFor } from "./budget.ts";

export interface LlmBudget {
  month: string;
  capCents: number;
  spentCents: number;
  remainingCents: number;
}

export const llmUsage = (b: LlmBudget): { pct: number; tone: Tone } => {
  const pct = b.capCents > 0 ? Math.min(1, b.spentCents / b.capCents) : 0;
  return { pct, tone: toneFor(pct) };
};

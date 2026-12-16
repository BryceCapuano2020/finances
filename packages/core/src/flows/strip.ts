import type { Cents } from "../domain.ts";

export interface CashFlowStripInput {
  incomeCents: Cents;
  spentCents: Cents;
  incomeLanded: boolean;
  savingsRate: number | null;
}

export interface CashFlowStrip {
  savedCents: Cents | null;
  incomeCents: Cents;
  spentCents: Cents;
  savingsRate: number | null;
}

/** The Cash flow strip: Saved is the headline, and it waits until income has landed. */
export const cashFlowStrip = (input: CashFlowStripInput): CashFlowStrip => ({
  savedCents: input.incomeLanded ? input.incomeCents - input.spentCents : null,
  incomeCents: input.incomeCents,
  spentCents: input.spentCents,
  savingsRate: input.savingsRate,
});

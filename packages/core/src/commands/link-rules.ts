import type { CategoryKind } from "../domain.ts";

export const sameRowProblem = (a: string, b: string) =>
  a === b ? "needs two different transactions" : null;

export const paybackProblem = (
  charge: { amountCents: number },
  payback: { amountCents: number },
  chargeKind: CategoryKind | null,
) => {
  if (charge.amountCents >= 0 || chargeKind !== "expense") {
    return "the charge must be an expense in an expense category";
  }
  return payback.amountCents <= 0 ? "the payback must be a credit" : null;
};

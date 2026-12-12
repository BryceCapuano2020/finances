import type { Cents, InvestmentFlow, IsoDate } from "../domain.ts";

export interface ContributionsSummary {
  inCents: Cents;
  outCents: Cents;
  netCents: Cents;
}

export const contributionsSummary = (
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
): ContributionsSummary => {
  const within = flows.filter((f) => f.date >= from && f.date <= to);
  const inCents = within.filter((f) => f.amountCents > 0).reduce((t, f) => t + f.amountCents, 0);
  const outCents =
    0 - within.filter((f) => f.amountCents < 0).reduce((t, f) => t + f.amountCents, 0);
  return { inCents, outCents, netCents: inCents - outCents };
};

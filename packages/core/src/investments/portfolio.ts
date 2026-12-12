import type { Account, Cents, IsoDate } from "../domain.ts";
import type { ValuePoint } from "./benchmark.ts";

export const portfolioValue = (accounts: Account[]): Cents =>
  accounts
    .filter((a) => a.type === "investment" && !a.closedOn)
    .reduce((total, a) => total + a.balanceCents, 0);

export const withPortfolioValue = (
  series: ValuePoint[],
  today: IsoDate,
  valueCents: Cents,
): ValuePoint[] => [...series.filter((p) => p.date < today), { date: today, valueCents }];

import type {
  Account,
  Cents,
  DatedBalance,
  InvestmentFlow,
  IsoDate,
  PricePoint,
} from "../domain.ts";
import { returnFlows } from "./arrivals.ts";
import { type Benchmark, benchmarkReturn, type ValuePoint } from "./benchmark.ts";
import type { Return } from "./chain.ts";
import type { ContributionsSummary } from "./contributions.ts";
import { portfolioValue } from "./portfolio.ts";
import { portfolioReturns } from "./portfolio-returns.ts";
import type { AccountReturn } from "./returns.ts";
import { timeWeightedReturn } from "./twr.ts";

export interface InvestmentInput {
  accounts: Account[];
  balances: DatedBalance[];
  flows: InvestmentFlow[];
  prices: PricePoint[];
  /** Accounts that took an imported account's history, with the day it ended. */
  takeovers?: ReadonlyMap<IsoDate, string[][]>;
  former?: Account[];
  formerBalances?: DatedBalance[];
}

export interface InvestmentPerformance {
  from: IsoDate;
  to: IsoDate;
  series: ValuePoint[];
  portfolioValueCents: Cents;
  twr: Return | null;
  benchmark: ({ symbol: string } & Benchmark) | null;
  contributions: ContributionsSummary | null;
  startValueCents: Cents | null;
  marketChangeCents: Cents | null;
  /** The day returns and contributions end. */
  asOf: IsoDate;
  /** Rows under the total, every one ending on `asOf`. */
  accounts: AccountReturn[];
  /** Each account to its own last day, for its own page. */
  ownAccounts: AccountReturn[];
  availability: { balances: boolean; flows: boolean; prices: boolean };
}

const BENCHMARK = "SPY";

export const investmentPerformance = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): InvestmentPerformance => {
  const { accounts, balances, flows, prices } = input;
  const returns = portfolioReturns(input, from, to);
  const { series, contributions } = returns;
  const { asOf } = returns.portfolio;
  const known = balances.length > 0 && returns.depositsKnown;
  const base = {
    from,
    to,
    series,
    portfolioValueCents: portfolioValue(accounts),
    asOf,
    startValueCents: returns.portfolio.startValueCents,
    marketChangeCents: returns.portfolio.marketChangeCents,
    accounts: returns.portfolio.accounts,
    ownAccounts: returns.accounts,
  };
  if (balances.length === 0) {
    return {
      ...base,
      contributions: null,
      twr: null,
      benchmark: null,
      availability: { balances: false, flows: known, prices: false },
    };
  }
  const start = series[0];
  const startDate = start?.date ?? from;
  const counted = known ? returnFlows(balances, flows, startDate, asOf) : null;
  const drawn = counted && returnFlows(balances, flows, startDate, to);
  return {
    ...base,
    contributions,
    twr: counted && timeWeightedReturn(balances, counted, startDate, asOf),
    benchmark:
      !counted || !drawn || prices.length === 0 || !start
        ? null
        : {
            symbol: BENCHMARK,
            series: benchmarkReturn(prices, drawn, start.valueCents, startDate, to).series,
            twr: benchmarkReturn(prices, counted, start.valueCents, startDate, asOf).twr,
          },
    availability: { balances: true, flows: known, prices: prices.length > 0 },
  };
};

// What the portfolio was worth on the range's last day. `portfolioValueCents` is today's.
export const valueAtRangeEnd = (
  { balances }: InvestmentInput,
  performance: InvestmentPerformance,
): Cents =>
  balances.every((b) => b.date <= performance.to)
    ? performance.portfolioValueCents
    : (performance.series.at(-1)?.valueCents ?? 0);

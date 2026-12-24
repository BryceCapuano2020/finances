import type {
  Account,
  Cents,
  DatedBalance,
  InvestmentFlow,
  IsoDate,
  PricePoint,
} from "../domain.ts";
import { netWorthSeries } from "../networth/index.ts";
import { returnFlows } from "./arrivals.ts";
import { type Benchmark, benchmarkReturn, type ValuePoint } from "./benchmark.ts";
import type { Return } from "./chain.ts";
import { type ContributionsSummary, contributionsSummary } from "./contributions.ts";
import { portfolioValue, withPortfolioValue } from "./portfolio.ts";
import { type AccountReturn, investmentReturns } from "./returns.ts";
import { timeWeightedReturn } from "./twr.ts";

export interface InvestmentInput {
  accounts: Account[];
  balances: DatedBalance[];
  flows: InvestmentFlow[];
  prices: PricePoint[];
}

export interface InvestmentPerformance {
  from: IsoDate;
  to: IsoDate;
  series: ValuePoint[];
  portfolioValueCents: Cents;
  twr: Return | null;
  benchmark: ({ symbol: string } & Benchmark) | null;
  contributions: ContributionsSummary;
  startValueCents: Cents | null;
  marketChangeCents: Cents | null;
  accounts: AccountReturn[];
  availability: { balances: boolean; flows: boolean; prices: boolean };
}

const BENCHMARK = "SPY";

const trackedValue = (accounts: Account[], balances: DatedBalance[], to: IsoDate): Cents => {
  const tracked = new Set(balances.filter((b) => b.date <= to).map((b) => b.accountId));
  return portfolioValue(accounts.filter((a) => tracked.has(a.id)));
};

export const investmentPerformance = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): InvestmentPerformance => {
  const { accounts, balances, flows, prices } = input;
  const returns = investmentReturns(input, from, to);
  const history = netWorthSeries({ accounts, balances, transactions: [] }, from, to, {
    backfill: false,
  }).map((p) => ({ date: p.date, valueCents: p.assetsCents + p.liabilitiesCents }));
  const reachesLatest = balances.every((b) => b.date <= to);
  const joined =
    history.length > 0 && reachesLatest
      ? withPortfolioValue(history, to, trackedValue(accounts, balances, to))
      : history;
  const firstValued = joined.findIndex((p) => p.valueCents > 0);
  const series = firstValued < 0 ? [] : joined.slice(firstValued);
  const base = {
    from,
    to,
    series,
    portfolioValueCents: portfolioValue(accounts),
    contributions: contributionsSummary(flows, from, to),
    startValueCents: returns.portfolio.startValueCents,
    marketChangeCents: returns.portfolio.marketChangeCents,
    accounts: returns.accounts,
  };
  if (balances.length === 0) {
    return {
      ...base,
      twr: null,
      benchmark: null,
      availability: { balances: false, flows: flows.length > 0, prices: false },
    };
  }
  const start = series[0];
  const startDate = start?.date ?? from;
  const moved = returnFlows(balances, flows, startDate, to);
  return {
    ...base,
    twr: moved && timeWeightedReturn(balances, moved, startDate, to),
    benchmark:
      !moved || prices.length === 0 || !start
        ? null
        : { symbol: BENCHMARK, ...benchmarkReturn(prices, moved, start.valueCents, startDate, to) },
    availability: { balances: true, flows: flows.length > 0, prices: prices.length > 0 },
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

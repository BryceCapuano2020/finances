import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";
import { fillGaps, gapCents } from "../networth/gap.ts";
import { netWorthSeries } from "../networth/index.ts";
import { oneSidedMoves, returnFlows } from "./arrivals.ts";
import type { ValuePoint } from "./benchmark.ts";
import { type ContributionsSummary, contributionsSummary } from "./contributions.ts";
import type { InvestmentInput } from "./performance.ts";
import { portfolioValue, withPortfolioValue } from "./portfolio.ts";
import { type InvestmentReturns, investmentReturns } from "./returns.ts";

const trackedValue = (accounts: Account[], balances: DatedBalance[], to: IsoDate): Cents => {
  const tracked = new Set(balances.filter((b) => b.date <= to).map((b) => b.accountId));
  return portfolioValue(accounts.filter((a) => tracked.has(a.id)));
};

/** The value of the accounts from the first day in the range they held anything. */
const valueSeries = (
  accounts: Account[],
  balances: DatedBalance[],
  from: IsoDate,
  to: IsoDate,
): ValuePoint[] => {
  const history = netWorthSeries({ accounts, balances, transactions: [] }, from, to, {
    backfill: false,
  }).map((p) => ({ date: p.date, valueCents: p.assetsCents + p.liabilitiesCents }));
  const reachesLatest = balances.every((b) => b.date <= to);
  const joined =
    history.length > 0 && reachesLatest
      ? withPortfolioValue(history, to, trackedValue(accounts, balances, to))
      : history;
  const firstValued = joined.findIndex((p) => p.valueCents > 0);
  return firstValued < 0 ? [] : joined.slice(firstValued);
};

const countedTwice = (
  { balances, matched = {} }: InvestmentInput,
  rows: InvestmentReturns["accounts"],
): Cents => {
  const sorted = [...balances].sort((a, b) => a.date.localeCompare(b.date));
  const own = (id: string) => sorted.filter((b) => b.accountId === id);
  const startOf = (id: string) => rows.find((r) => r.accountId === id)?.startDate;
  return Object.entries(matched).reduce((total, [id, day]) => {
    const before = own(id).findLast((b) => b.date < day);
    const after = own(id).find((b) => b.date >= day);
    const start = startOf(id);
    if (!before || !after || !start || start >= day) return total;
    const fill = fillGaps(gapCents(before.balanceCents, after.balanceCents));
    const joined = rows.filter((r) => own(r.accountId)[0]?.date === day && r.accountId !== id);
    return joined.reduce((sum, r) => sum + fill(r.startValueCents ?? 0), total);
  }, 0);
};

export interface PortfolioReturns extends InvestmentReturns {
  series: ValuePoint[];
  /** What was paid in up to the shared day, a move between accounts counted at both ends. */
  contributions: ContributionsSummary | null;
}

/** The returns with the total as the Wealth screen has it. */
export const portfolioReturns = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): PortfolioReturns => {
  const returns = investmentReturns(input, from, to);
  const { depositsKnown, paidIn, received, portfolio } = returns;
  const { asOf } = portfolio;
  const series = valueSeries(input.accounts, input.balances, from, to);
  const startDate = series[0]?.date ?? from;
  const told =
    input.balances.length > 0 &&
    depositsKnown &&
    returnFlows(input.balances, input.flows, startDate, asOf) !== null &&
    oneSidedMoves(input.balances, input.flows, startDate, asOf).concerned.size === 0;
  const contributions = told ? contributionsSummary(paidIn, "", asOf) : null;
  // Money moved into a new account is in the start of both, so the total starts without it.
  const twice =
    contributionsSummary(received, "", asOf).netCents + countedTwice(input, returns.accounts);
  const startValueCents =
    portfolio.startValueCents === null ? null : portfolio.startValueCents - twice;
  return {
    ...returns,
    series,
    contributions,
    portfolio: {
      ...portfolio,
      startValueCents,
      valueChangeCents:
        startValueCents === null || portfolio.valueCents === null
          ? null
          : portfolio.valueCents - startValueCents,
      netContributionsCents:
        input.balances.length === 0
          ? portfolio.netContributionsCents
          : (contributions?.netCents ?? null),
    },
  };
};

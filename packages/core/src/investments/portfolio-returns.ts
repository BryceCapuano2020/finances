import type { Account, Cents, DatedBalance, IsoDate } from "../domain.ts";
import { oldMoney } from "../networth/gap.ts";
import { netWorthSeries } from "../networth/index.ts";
import { oneSidedMoves, returnFlows } from "./arrivals.ts";
import type { ValuePoint } from "./benchmark.ts";
import { type ContributionsSummary, contributionsSummary } from "./contributions.ts";
import { formerInRange, formerValueOn, startCountedForParts } from "./former.ts";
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
  { balances, takeovers = new Map() }: InvestmentInput,
  rows: InvestmentReturns["accounts"],
): Cents => {
  const sorted = [...balances].sort((a, b) => a.date.localeCompare(b.date));
  const own = (id: string) => sorted.filter((b) => b.accountId === id);
  return [...takeovers].reduce((total, [day, chains]) => {
    const moved = chains.flatMap((ids) => {
      const row = rows.find((r) => ids.includes(r.accountId));
      if (!row?.startDate || row.startDate >= day) return [];
      const before = own(row.accountId).findLast((b) => b.date < day);
      const after = own(row.accountId).find((b) => b.date >= day);
      return before && after ? [{ before, after }] : [];
    });
    const joined = rows
      .filter((r) => !chains.flat().includes(r.accountId) && own(r.accountId)[0]?.date === day)
      .map((r) => r.startValueCents ?? 0);
    const fill = oldMoney(
      moved.map((m) => ({ before: m.before.balanceCents, after: m.after.balanceCents })),
      joined,
      moved
        .map((m) => m.before.date)
        .sort()
        .at(-1),
      day,
    );
    return joined.reduce((sum, cents) => sum + fill(cents), total);
  }, 0);
};

export interface PortfolioReturns extends InvestmentReturns {
  series: ValuePoint[];
  /** What was paid in up to the shared day, a move between accounts counted at both ends. */
  contributions: ContributionsSummary | null;
}

/** One account on its own. A replaced account's money belongs only to the total of all. */
export const onlyAccount = (input: InvestmentInput, id: string): InvestmentInput => ({
  ...input,
  accounts: input.accounts.filter((a) => a.id === id),
  former: [],
  formerBalances: [],
});

/** The returns with the total as the Wealth screen has it. */
export const portfolioReturns = (
  input: InvestmentInput,
  from: IsoDate,
  to: IsoDate,
): PortfolioReturns => {
  const returns = investmentReturns(input, from, to);
  const { paidIn, received, portfolio } = returns;
  const former = formerInRange(input, from);
  const depositsKnown = returns.depositsKnown && former.length === 0;
  const { asOf } = portfolio;
  const series = valueSeries(
    [...input.accounts, ...former],
    [...input.balances, ...(input.formerBalances ?? [])],
    from,
    to,
  );
  const startDate = series[0]?.date ?? from;
  const told =
    input.balances.length > 0 &&
    depositsKnown &&
    returnFlows(input.balances, input.flows, startDate, asOf) !== null &&
    oneSidedMoves(input.balances, input.flows, startDate, asOf).concerned.size === 0;
  const contributions = told ? contributionsSummary(paidIn, "", asOf) : null;
  // Money moved into a new account is in the start of both, so the total starts without it.
  const twice =
    contributionsSummary(received, "", asOf).netCents +
    countedTwice(input, returns.accounts) +
    startCountedForParts(input, returns.accounts, from);
  const startValueCents =
    portfolio.startValueCents === null ? null : portfolio.startValueCents - twice;
  const valueCents =
    portfolio.valueCents === null ? null : portfolio.valueCents + formerValueOn(input, from, asOf);
  return {
    ...returns,
    depositsKnown,
    series,
    contributions,
    portfolio: {
      ...portfolio,
      startValueCents,
      valueCents,
      marketChangeCents: former.length ? null : portfolio.marketChangeCents,
      valueChangeCents:
        startValueCents === null || valueCents === null ? null : valueCents - startValueCents,
      netContributionsCents:
        input.balances.length === 0
          ? portfolio.netContributionsCents
          : (contributions?.netCents ?? null),
    },
  };
};

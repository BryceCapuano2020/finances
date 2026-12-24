import { addDays, daysBetween } from "../dates.ts";
import type { DatedBalance, IsoDate, NetWorthBandPoint } from "../domain.ts";
import type { ValuePoint } from "../investments/benchmark.ts";
import type { InvestmentInput, InvestmentPerformance } from "../investments/performance.ts";
import { investmentReturns } from "../investments/returns.ts";
import { timeWeightedReturn } from "../investments/twr.ts";
import { demoAccounts } from "./accounts.ts";
import { DEMO_TODAY } from "./today.ts";

const HISTORY_DAYS = 365;
const accounts = demoAccounts();

const LATE_ACCOUNT_CENTS = 4_000_000;
const CONNECTED_DAYS_AGO = 200;
const CASH_DRIFT_CENTS = 3_000;
const INVESTMENT_DRIFT_CENTS = 6_000;

const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
};

const stepFor = (type: string, balanceCents: number, i: number, next: () => number): number => {
  const scale = Math.abs(balanceCents);
  if (type === "investment") return Math.round(scale * (0.0006 + (next() - 0.45) * 0.01));
  if (type === "credit")
    return i % 30 === 0 ? Math.round(scale * 0.8) : -Math.round(scale * next() * 0.03);
  return i % 14 === 0 ? Math.round(scale * 0.12) : -Math.round(scale * next() * 0.012);
};

const pathFor = (a: (typeof accounts)[number], days: number, seed: number): number[] => {
  const next = seeded(seed);
  const path = [0];
  for (let i = 1; i < days; i++)
    path.push((path[i - 1] ?? 0) + stepFor(a.type, a.balanceCents, i, next));
  const shift = a.balanceCents - (path.at(-1) ?? 0);
  return path.map((v) => v + shift);
};

export const demoAccountHistory = (from: IsoDate, to: IsoDate): DatedBalance[] => {
  const days = daysBetween(from, to);
  return accounts
    .filter((a) => !a.closedOn)
    .flatMap((a, n) =>
      pathFor(a, days, 7_919 * (n + 1)).map((balanceCents, i) => ({
        accountId: a.id,
        date: addDays(from, i),
        balanceCents,
      })),
    );
};

const rawBand = (...types: string[]): number =>
  accounts
    .filter((a) => types.includes(a.type) && (a.type !== "credit" || a.balanceCents > 0))
    .reduce((s, a) => s + a.balanceCents, 0);

const demoSplit = (connectedLate: boolean): Record<string, number> =>
  Object.fromEntries(
    accounts
      .filter((a) => !a.closedOn && !(connectedLate && a.id === "savings"))
      .map((a) => [a.id, a.id === "savings" ? LATE_ACCOUNT_CENTS : a.balanceCents]),
  );

export const demoNetWorth = (backfill = true): NetWorthBandPoint[] => {
  const cash = rawBand("cash", "credit");
  const investments = rawBand("investment");
  const liabilities = accounts
    .filter((a) => a.balanceCents < 0)
    .reduce((s, a) => s + a.balanceCents, 0);
  return Array.from({ length: HISTORY_DAYS * 3 + 1 }, (_, i) => {
    const back = HISTORY_DAYS * 3 - i;
    const wiggle = back === 0 ? 0 : Math.round(Math.sin(i / 9) * 150_000);
    const late = !backfill && back > CONNECTED_DAYS_AGO ? LATE_ACCOUNT_CENTS : 0;
    const cashCents = cash - back * CASH_DRIFT_CENTS - late;
    const investmentsCents = investments - back * INVESTMENT_DRIFT_CENTS + wiggle;
    return {
      date: addDays(DEMO_TODAY, -back),
      cashCents,
      investmentsCents,
      otherCents: 0,
      assetsCents: cashCents + investmentsCents,
      liabilitiesCents: liabilities - back * 1_000,
    };
  });
};

export const demoNetWorthByAccount = (backfill = true): NetWorthBandPoint[] =>
  demoNetWorth(backfill).map((p, i) => ({
    ...p,
    accountCents: demoSplit(!backfill && HISTORY_DAYS * 3 - i > CONNECTED_DAYS_AGO),
  }));

const INVESTMENT_START_CENTS = 9_000_000;
const BENCHMARK_GAIN_RATIO = 1.05;
const MONTHLY_DEPOSIT_CENTS = 100_000;
const EARLY_TILT_CENTS = 200_000;

const depositsOn = (points: ValuePoint[]) =>
  points
    .filter((_, i) => i > 0 && i % 30 === 0)
    .map((p) => ({ accountId: "demo", date: p.date, amountCents: MONTHLY_DEPOSIT_CENTS }));

const seriesReturn = (points: ValuePoint[], from: string, to: string) => {
  const balances = points.map((p) => ({
    accountId: "demo",
    date: p.date,
    balanceCents: p.valueCents,
  }));
  const flows = depositsOn(points);
  return timeWeightedReturn(balances, flows, from, to);
};

type Portfolio = Omit<
  InvestmentPerformance,
  "startValueCents" | "marketChangeCents" | "asOf" | "accounts" | "ownAccounts"
>;

const demoInvested = (hiddenIds: readonly string[]) =>
  accounts.filter((a) => a.type === "investment" && !hiddenIds.includes(a.id));

const demoPortfolio = (
  from: string,
  to: string,
  scenario: string | null,
  hiddenIds: readonly string[],
): Portfolio => {
  const total = demoInvested(hiddenIds).reduce((sum, a) => sum + a.balanceCents, 0);
  if (scenario === "single-point") {
    const only = { date: to, valueCents: total };
    return {
      from,
      to,
      series: [only],
      portfolioValueCents: total,
      twr: { total: 0, annualized: null },
      benchmark: { symbol: "SPY", series: [only], twr: { total: 0, annualized: null } },
      contributions: { inCents: 0, outCents: 0, netCents: 0 },
      availability: { balances: true, flows: false, prices: true },
    };
  }
  const days = daysBetween(from, to);
  const dayPoint = (i: number, growth: number, bias: number): ValuePoint => {
    const deposits = Math.floor(i / 30) * MONTHLY_DEPOSIT_CENTS;
    const wiggle = Math.sin(i / 11 + bias) * 80_000;
    return {
      date: addDays(from, i),
      valueCents: Math.round(
        INVESTMENT_START_CENTS * (1 + growth * (i / Math.max(days, 1))) + deposits + wiggle,
      ),
    };
  };
  const indices = Array.from({ length: days + 1 }, (_, i) => i);
  const endOn = (points: ValuePoint[], end = total): ValuePoint[] => {
    const last = points.at(-1)?.valueCents || 1;
    return points.map((p) => ({ ...p, valueCents: Math.round((p.valueCents * end) / last) }));
  };
  const deposited = Math.floor(days / 30) * MONTHLY_DEPOSIT_CENTS;
  const series = endOn(indices.map((i) => dayPoint(i, 0.09, 0)));
  const raw = indices.map((i) => dayPoint(i, 0.11, 2));
  const rawFirst = raw[0]?.valueCents ?? 0;
  const startCents = series[0]?.valueCents ?? 0;
  const rawGain = (raw.at(-1)?.valueCents ?? 0) - rawFirst || 1;
  const gainScale = ((total - startCents) * BENCHMARK_GAIN_RATIO) / rawGain;
  const benchmarkSeries = raw.map((p) => ({
    ...p,
    valueCents: Math.round(startCents + (p.valueCents - rawFirst) * gainScale),
  }));
  return {
    from,
    to,
    series,
    portfolioValueCents: total,
    twr: seriesReturn(series, from, to),
    benchmark:
      scenario === "no-prices"
        ? null
        : {
            symbol: "SPY",
            series: benchmarkSeries,
            twr: seriesReturn(benchmarkSeries, from, to),
          },
    contributions: { inCents: deposited, outCents: 0, netCents: deposited },
    availability: {
      balances: true,
      flows: scenario !== "no-flows",
      prices: scenario !== "no-prices",
    },
  };
};

// Money moved between the accounts early in the range, so each has its own return.
const splitByAccount = (
  { series, portfolioValueCents, availability }: Portfolio,
  hiddenIds: readonly string[],
): InvestmentInput => {
  const held = demoInvested(hiddenIds);
  const lift = new Map(
    series.map((p, i) => [
      p.date,
      Math.round(EARLY_TILT_CENTS * (1 - i / (series.length - 1 || 1))),
    ]),
  );
  const tiltOf = (i: number, cents: number): number =>
    held.length < 2 ? 0 : i === 0 ? -cents : i === held.length - 1 ? cents : 0;
  const split = <T>(cents: number, row: (accountId: string, part: number) => T): T[] => {
    let left = cents;
    return held.map((a, i) => {
      const part =
        i === held.length - 1 ? left : Math.round((cents * a.balanceCents) / portfolioValueCents);
      left -= part;
      return row(a.id, part);
    });
  };
  return {
    accounts: availability.flows
      ? held.map((a) => ({
          ...a,
          depositsKnownSince: series[0]?.date ?? "",
          depositsCheckedOn: series.at(-1)?.date ?? "",
        }))
      : held,
    balances: series.flatMap(({ date, valueCents }) =>
      split(valueCents, (accountId, balanceCents) => ({ accountId, date, balanceCents })).map(
        (b, i) => ({ ...b, balanceCents: b.balanceCents + tiltOf(i, lift.get(date) ?? 0) }),
      ),
    ),
    flows: availability.flows
      ? depositsOn(series).flatMap(({ date, amountCents }) =>
          split(amountCents, (accountId, part) => ({ accountId, date, amountCents: part })),
        )
      : [],
    prices: [],
  };
};

export const demoInvestmentInput = (
  from: string,
  to: string,
  scenario: string | null = null,
  hiddenIds: readonly string[] = [],
): InvestmentInput => splitByAccount(demoPortfolio(from, to, scenario, hiddenIds), hiddenIds);

export const demoInvestments = (
  from: string,
  to: string,
  scenario: string | null = null,
  hiddenIds: readonly string[] = [],
): InvestmentPerformance => {
  const portfolio = demoPortfolio(from, to, scenario, hiddenIds);
  const returns = investmentReturns(splitByAccount(portfolio, hiddenIds), from, to);
  return {
    ...portfolio,
    startValueCents: returns.portfolio.startValueCents,
    marketChangeCents: returns.portfolio.marketChangeCents,
    asOf: returns.portfolio.asOf,
    accounts: returns.portfolio.accounts,
    ownAccounts: returns.accounts,
  };
};

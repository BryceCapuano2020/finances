import {
  type Account,
  addDays,
  changeOf,
  daysBetween,
  formatAxis,
  portfolioValue,
  valueAxis,
} from "@finances/core";
import type { Sources } from "./account-sources.ts";
import { dateInputLabel, sinceDate } from "./dates.ts";
import type { MoneyFormat } from "./format.ts";
import {
  byAccountRows,
  INVESTMENT_RANGES,
  type InvestmentRange,
  investmentFrom,
  percentLabel,
  performanceVisible,
  type SeriesPoint,
  sectionFigures,
  toSeries,
} from "./investments.ts";
import { axisDate, tickIndexes } from "./wealth-chart.ts";

const aYear = (ratio: number | null | undefined): string | null =>
  ratio === null || ratio === undefined ? null : `${percentLabel(ratio)} a year`;

const tile = (label: string, value: string, sub: string | null = null) => ({ label, value, sub });

const changeText = (money: MoneyFormat, cents: number): string => {
  const { arrow, size } = changeOf(cents, money);
  const word = arrow === "up" ? "Up " : arrow === "down" ? "Down " : "";
  return `${word}${money.formatDollars(size)}`;
};

const chartOf = (
  money: MoneyFormat,
  portfolio: SeriesPoint[],
  benchmark: SeriesPoint[],
  compared: boolean,
) => {
  const all = [...portfolio, ...benchmark].sort((a, b) => a.date.localeCompare(b.date));
  const first = all[0]?.date ?? "";
  const span = daysBetween(first, all.at(-1)?.date ?? first);
  const axis = valueAxis(all.map((p) => p.cents));
  const point = (p: SeriesPoint) => ({ day: daysBetween(first, p.date), cents: p.cents });
  const reference = new Map(benchmark.map((p) => [p.date, p.cents]));
  const label = compared ? "Portfolio vs SPY, same contributions" : "Portfolio value";
  const ends = (series: SeriesPoint[]) =>
    [...new Set([series[0], series.at(-1)])].flatMap((p) => p ?? []);
  const run = ends(portfolio)
    .map((p) => `${dateInputLabel(p.date)} ${money.formatDollars(p.cents)}`)
    .join(" to ");
  const against = ends(benchmark)
    .map((p) => money.formatDollars(p.cents))
    .join(" to ");
  return {
    label,
    spoken: [label, run, ...(against ? [`SPY ${against}`] : [])].join(", "),
    points: portfolio.map(point),
    reference: benchmark.map(point),
    legend: benchmark.length > 0 ? ["Portfolio", "SPY with the same contributions"] : ["Portfolio"],
    tips: portfolio.map((p) => {
      const against = reference.get(p.date);
      return {
        date: dateInputLabel(p.date),
        value: money.formatDollars(p.cents),
        reference: against === undefined ? null : money.formatDollars(against),
        short: formatAxis(p.cents),
        shortReference: against === undefined ? null : formatAxis(against),
      };
    }),
    low: axis.lo,
    high: axis.hi,
    yTicks: axis.ticks.map((cents) => ({ cents, label: formatAxis(cents) })),
    xTicks: [...new Set(tickIndexes(span + 1))].map((day) => ({
      day,
      label: axisDate(addDays(first, day), span),
    })),
  };
};

export const investmentsSection = (
  money: MoneyFormat,
  accounts: Account[],
  today: string,
  range: InvestmentRange,
  feed: Sources,
  lastCheck: (account: Account) => string,
) => {
  const from = investmentFrom(range, today, feed.netWorth?.[0]?.date);
  const data = feed.investments(from);
  const held = portfolioValue(accounts);
  const error = feed.investmentsError;
  if (!(error && held > 0) && !performanceVisible(held, data?.series)) return null;
  const { history, trusted, stale, compared, market, end, waiting } = sectionFigures(
    data,
    accounts,
    today,
    lastCheck,
  );
  const c = data?.contributions;
  const firstDay = data?.series?.[0]?.date;
  return {
    since:
      [history && firstDay ? `since ${sinceDate(firstDay, today)}` : "", end]
        .filter(Boolean)
        .join(" ") || null,
    ranges:
      history || range !== INVESTMENT_RANGES[0]
        ? INVESTMENT_RANGES.map((value) => ({ value, selected: value === range }))
        : [],
    error,
    waiting,
    byAccount: (data ? byAccountRows(data, accounts, stale, today, money) : []).map((r) => {
      const market = r.shownMarketChangeCents;
      const change = market === null ? null : changeOf(market, money);
      return {
        id: r.accountId,
        name: r.name,
        since: r.since,
        value: money.formatDollars(r.shownBalanceCents),
        marketArrow: change?.arrow ?? null,
        marketChange: change ? money.formatDollars(change.size) : "-",
        return: r.returnLabel,
      };
    }),
    tiles: [
      tile("Portfolio value", data ? money.formatDollars(held) : "-"),
      ...(history && trusted
        ? [
            tile("Return", percentLabel(data?.twr?.total), aYear(data?.twr?.annualized)),
            ...(compared
              ? [
                  tile(
                    "SPY return",
                    percentLabel(compared.twr.total),
                    aYear(compared.twr.annualized),
                  ),
                ]
              : []),
          ]
        : []),
      ...(market === null ? [] : [tile("Market change", changeText(money, market))]),
      ...(trusted ? [tile("Net contributions", c ? money.formatSigned(c.netCents) : "-")] : []),
    ],
    chart: history
      ? chartOf(money, toSeries(data?.series), toSeries(compared?.series), Boolean(compared))
      : null,
  };
};

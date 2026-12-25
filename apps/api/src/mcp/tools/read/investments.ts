import {
  accountCheckAt,
  addDays,
  daysBetween,
  type IsoDate,
  invalidInput,
  investmentPerformance,
  isCash,
  pageLimit,
  paginate,
  performanceVisible,
  portfolioValue,
  type Return,
  readCursor,
  returnsShown,
  arg as s,
  valueAtRangeEnd,
} from "@finances/core";
import { investmentInput } from "../../../db/investment-input.ts";
import type { AgentLedger } from "../../contract.ts";
import { bankChecks } from "./banks.ts";
import { loadReference } from "./load.ts";
import { MAX_DAY_RANGE, monthEnds } from "./networth.ts";
import { CURRENCY, readTool, YEAR_RANGE, yearRange } from "./tool.ts";

const MAX_DAYS = 5 * 366;
const PERCENT = 10_000;

export const percent = (ratio: number) => Math.round(ratio * PERCENT) / 100;

const holding = s.obj({
  account_id: s.str(),
  symbol: s.str(),
  quantity: s.num(),
  value_cents: s.cents(),
  cost_basis_cents: s.nullable(s.cents()),
});

const returns = (r: Return | null | undefined) =>
  r
    ? {
        twr_pct: percent(r.total),
        annualized_pct: r.annualized === null ? null : percent(r.annualized),
      }
    : null;

const point = s.obj({ date: s.date(), value_cents: s.cents() });

const linePoints = (rows: { date: string; valueCents: number }[], daily: boolean) =>
  (daily ? rows : monthEnds(rows)).map((p) => ({ date: p.date, value_cents: p.valueCents }));

export const investmentRange = (input: { from?: IsoDate; to?: IsoDate }, today: IsoDate) => {
  const range = yearRange(input, today);
  if (range.from > range.to || daysBetween(range.from, range.to) > MAX_DAYS)
    throw invalidInput(
      "the range must run forward and cover at most five years",
      "Pass from and to as dates.",
      { from: "2030-01-01", to: "2030-12-31" },
    );
  return range;
};

export const screenShowsReturns = async (ledger: AgentLedger, today: IsoDate) => {
  const from = addDays(today, -365);
  const input = await investmentInput(ledger, from, today);
  return performanceVisible(
    portfolioValue(input.accounts.filter((a) => !a.hidden)),
    investmentPerformance(input, from, today).series,
  );
};

export const getInvestments = readTool({
  name: "get_investments",
  title: "Investments",
  description:
    "Holdings of open investment accounts, portfolio value, time-weighted return, S&P 500 (SPY) return over the range and net contributions. Returns are percent, null without history. returns_trusted false: screen shows only value and holdings, returns are null. net_contributions_untrusted true: app hides net contributions, never report it. Hidden accounts, unvalued holdings left out.",
  input: s.obj({
    ...YEAR_RANGE,
    series: s.describe(s.opt(s.bool()), "Add each month's last value, and SPY's"),
    interval: s.describe(
      s.opt(s.oneOf(["day", "month"])),
      "day for every series point, one year at most",
    ),
    cursor: s.opt(s.str()),
    limit: s.opt(s.int(1, 200)),
  }),
  output: s.obj({
    currency: s.str(),
    portfolio_value_cents: s.cents(),
    twr_pct: s.nullable(s.num()),
    twr_annualized_pct: s.nullable(s.num()),
    benchmark: s.nullable(s.obj({ symbol: s.str(), twr_pct: s.num() })),
    benchmark_annualized_pct: s.opt(s.nullable(s.num())),
    benchmark_series: s.opt(s.arr(point)),
    series: s.opt(s.arr(point)),
    net_contributions_cents: s.cents(),
    as_of: s.str(),
    net_contributions_untrusted: s.opt(s.bool()),
    returns_trusted: s.bool(),
    holdings: s.arr(holding),
    next_cursor: s.nullable(s.str()),
  }),
  async run(input, ctx) {
    const { from, to } = investmentRange(input, ctx.today);
    const daily = input.interval === "day";
    if (daily && daysBetween(from, to) > MAX_DAY_RANGE)
      throw invalidInput(
        "day points are limited to one year",
        "Use interval month, or a shorter range.",
        { from: "2030-01-01", to: "2030-12-31", interval: "day" },
      );
    const found = await investmentInput(ctx.ledger, from, to);
    const perf = investmentPerformance(found, from, to);
    const snapshot = await loadReference(ctx);
    const open = new Set(
      snapshot.accounts
        .filter((a) => a.type === "investment" && !a.closedOn && !a.hidden)
        .map((a) => a.id),
    );
    const held = snapshot.holdings
      .filter((h) => open.has(h.accountId) && !isCash(h))
      // A row with an unknown figure is left to get_holdings, which can say null.
      .flatMap(({ accountId, symbol, quantity, valueCents, costBasisCents }) =>
        quantity === null || valueCents === null
          ? []
          : {
              account_id: accountId,
              symbol,
              quantity,
              value_cents: valueCents,
              cost_basis_cents: costBasisCents,
            },
      );
    const query = JSON.stringify({ from, to });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    const page = paginate(held.slice(offset, offset + limit + 1), { limit, offset, query });
    const checks = await bankChecks(ctx);
    const trusted =
      (await screenShowsReturns(ctx.ledger, ctx.today)) &&
      returnsShown(perf.availability.flows, snapshot.accounts, ctx.today, (a) =>
        accountCheckAt(a, checks),
      );
    const total = trusted ? returns(perf.twr) : null;
    const bench = trusted ? returns(perf.benchmark?.twr) : null;
    return {
      currency: CURRENCY,
      portfolio_value_cents: valueAtRangeEnd(found, perf),
      twr_pct: total?.twr_pct ?? null,
      twr_annualized_pct: total?.annualized_pct ?? null,
      benchmark:
        perf.benchmark && bench ? { symbol: perf.benchmark.symbol, twr_pct: bench.twr_pct } : null,
      ...(input.series && perf.benchmark && bench
        ? {
            benchmark_annualized_pct: bench.annualized_pct,
            benchmark_series: linePoints(perf.benchmark.series, daily),
          }
        : {}),
      ...(input.series ? { series: linePoints(perf.series, daily) } : {}),
      net_contributions_cents: perf.contributions?.netCents ?? 0,
      as_of: perf.asOf,
      ...(trusted && perf.contributions ? {} : { net_contributions_untrusted: true }),
      returns_trusted: trusted,
      holdings: page.rows,
      next_cursor: page.next_cursor,
    };
  },
});

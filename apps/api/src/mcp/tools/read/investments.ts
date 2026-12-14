import {
  daysBetween,
  invalidInput,
  investmentPerformance,
  pageLimit,
  paginate,
  type Return,
  readCursor,
  arg as s,
} from "@finances/core";
import { investmentInput } from "../../../db/investment-input.ts";
import { loadReference } from "./load.ts";
import { CURRENCY, readTool } from "./tool.ts";

const MAX_DAYS = 5 * 366;
const PERCENT = 10_000;

const percent = (ratio: number) => Math.round(ratio * PERCENT) / 100;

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

export const getInvestments = readTool({
  name: "get_investments",
  title: "Investments",
  description:
    "Holdings of open investment accounts, the portfolio value, the time-weighted return over the range, the S&P 500 (SPY) return over the same range and net contributions. Returns are in percent. Returns are null when the history is missing. Hidden accounts are left out.",
  input: s.obj({
    from: s.date(),
    to: s.date(),
    cursor: s.opt(s.str()),
    limit: s.opt(s.int(1, 200)),
  }),
  output: s.obj({
    currency: s.str(),
    portfolio_value_cents: s.cents(),
    twr_pct: s.nullable(s.num()),
    twr_annualized_pct: s.nullable(s.num()),
    benchmark: s.nullable(s.obj({ symbol: s.str(), twr_pct: s.num() })),
    net_contributions_cents: s.cents(),
    holdings: s.arr(holding),
    next_cursor: s.nullable(s.str()),
  }),
  async run(input, ctx) {
    if (input.from > input.to || daysBetween(input.from, input.to) > MAX_DAYS)
      throw invalidInput(
        "the range must run forward and cover at most five years",
        "Pass from and to as dates.",
        {
          from: "2030-01-01",
          to: "2030-12-31",
        },
      );
    const perf = investmentPerformance(
      await investmentInput(ctx.ledger, input.from, input.to),
      input.from,
      input.to,
    );
    const snapshot = await loadReference(ctx);
    const open = new Set(
      snapshot.accounts
        .filter((a) => a.type === "investment" && !a.closedOn && !a.hidden)
        .map((a) => a.id),
    );
    const held = snapshot.holdings
      .filter((h) => open.has(h.accountId))
      .map((h) => ({
        account_id: h.accountId,
        symbol: h.symbol,
        quantity: h.quantity,
        value_cents: h.valueCents,
        cost_basis_cents: h.costBasisCents,
      }));
    const query = JSON.stringify({ from: input.from, to: input.to });
    const offset = readCursor(input.cursor, query);
    const limit = pageLimit(input.limit);
    const page = paginate(held.slice(offset, offset + limit + 1), { limit, offset, query });
    const total = returns(perf.twr);
    const bench = returns(perf.benchmark?.twr);
    return {
      currency: CURRENCY,
      portfolio_value_cents: perf.portfolioValueCents,
      twr_pct: total?.twr_pct ?? null,
      twr_annualized_pct: total?.annualized_pct ?? null,
      benchmark:
        perf.benchmark && bench ? { symbol: perf.benchmark.symbol, twr_pct: bench.twr_pct } : null,
      net_contributions_cents: perf.contributions.netCents,
      holdings: page.rows,
      next_cursor: page.next_cursor,
    };
  },
});

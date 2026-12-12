import {
  addDays,
  benchmarkReturn,
  contributionsSummary,
  netWorthSeries,
  portfolioValue,
  timeWeightedReturn,
  withPortfolioValue,
} from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseRange } from "./ledger-input.ts";
import { badRequest } from "./ledger-respond.ts";

const MAX_DAYS = 5 * 366;
const BENCHMARK = "SPY";
const PRICE_LOOKBACK_DAYS = 7;

export const ledgerInvestmentRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/investments/performance", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"), MAX_DAYS);
    if (!range) return badRequest("from and to must be YYYY-MM-DD, at most 5 years apart");
    const { from, to } = range;
    const ledger = store();

    const accounts = (await ledger.accounts()).filter(
      (a) => a.type === "investment" && !a.closedOn,
    );
    const open = new Set(accounts.map((a) => a.id));
    const balances = (await ledger.accountBalances()).filter((b) => open.has(b.accountId));
    const flows = (await ledger.investmentFlows(from, to)).filter((f) => open.has(f.accountId));
    const contributions = contributionsSummary(flows, from, to);
    const portfolioValueCents = portfolioValue(accounts);
    const history = netWorthSeries({ accounts, balances, transactions: [] }, from, to, {
      backfill: false,
    }).map((p) => ({ date: p.date, valueCents: p.assetsCents + p.liabilitiesCents }));
    const reachesLatest = balances.every((b) => b.date <= to);
    const series =
      history.length > 0 && reachesLatest
        ? withPortfolioValue(history, to, portfolioValueCents)
        : history;

    if (balances.length === 0) {
      const availability = { balances: false, flows: flows.length > 0, prices: false };
      return c.json({
        from,
        to,
        series,
        portfolioValueCents,
        twr: null,
        benchmark: null,
        contributions,
        availability,
      });
    }

    const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
    const startValueCents = series.find((p) => p.date === from)?.valueCents ?? 0;
    const benchmark =
      prices.length === 0
        ? null
        : { symbol: BENCHMARK, ...benchmarkReturn(prices, flows, startValueCents, from, to) };
    return c.json({
      from,
      to,
      series,
      portfolioValueCents,
      twr: timeWeightedReturn(balances, flows, from, to),
      benchmark,
      contributions,
      availability: { balances: true, flows: flows.length > 0, prices: prices.length > 0 },
    });
  });

  return app;
};

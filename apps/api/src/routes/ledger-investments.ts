import { addDays, investmentPerformance } from "@finances/core";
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
      (a) => a.type === "investment" && !a.closedOn && !a.hidden,
    );
    const open = new Set(accounts.map((a) => a.id));
    const balances = (await ledger.accountBalances()).filter((b) => open.has(b.accountId));
    const flows = (await ledger.investmentFlows(from, to)).filter((f) => open.has(f.accountId));
    const prices = await ledger.prices(BENCHMARK, addDays(from, -PRICE_LOOKBACK_DAYS), to);
    return c.json(investmentPerformance({ accounts, balances, flows, prices }, from, to));
  });

  return app;
};

import { investmentPerformance } from "@finances/core";
import { Hono } from "hono";
import { investmentInput } from "../db/investment-input.ts";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseRange } from "./ledger-input.ts";
import { badRequest } from "./ledger-respond.ts";

const MAX_DAYS = 5 * 366;

export const ledgerInvestmentRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/investments/performance", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"), MAX_DAYS);
    if (!range) return badRequest("from and to must be YYYY-MM-DD, at most 5 years apart");
    const { from, to } = range;
    return c.json(investmentPerformance(await investmentInput(store(), from, to), from, to));
  });

  return app;
};

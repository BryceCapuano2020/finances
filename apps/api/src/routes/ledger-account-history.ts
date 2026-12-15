import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseRange } from "./ledger-input.ts";
import { badRequest } from "./ledger-respond.ts";

const MAX_DAYS = 366;

export const ledgerAccountHistoryRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/account-history", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"), MAX_DAYS);
    if (!range) return badRequest("from and to must be YYYY-MM-DD, at most a year apart");
    const balances = await store().accountBalances();
    return c.json(balances.filter((b) => b.date >= range.from && b.date <= range.to));
  });

  return app;
};

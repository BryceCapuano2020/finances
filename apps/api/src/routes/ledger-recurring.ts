import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseDecision, parseStreamKey } from "./ledger-input-daily.ts";
import { badRequest } from "./ledger-respond.ts";

export const ledgerRecurringRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/recurring/decisions", async (c) => c.json(await store().recurringDecisions()));

  app.put("/recurring/decisions/:key", async (c) => {
    const streamKey = parseStreamKey(c.req.param("key"));
    const decision = parseDecision(await c.req.json().catch(() => null));
    if (!streamKey || !decision) {
      return badRequest(
        "key must be 1 to 200 characters, body needs decision confirmed or rejected",
      );
    }
    return c.json(await store().setRecurringDecision(streamKey, decision));
  });

  return app;
};

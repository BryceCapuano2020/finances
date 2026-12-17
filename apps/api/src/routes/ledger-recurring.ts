import { addBill, chargeStream, type IsoDate } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseDecision, parseStreamKey } from "./ledger-input-daily.ts";
import { badRequest } from "./ledger-respond.ts";

export const ledgerRecurringRoutes = (
  store: () => OverridableLedger,
  today: (c: { env: unknown }) => IsoDate,
) => {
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

  app.post("/recurring/bills", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { transactionId?: unknown } | null;
    const id = typeof body?.transactionId === "string" ? body.transactionId : "";
    const charge = id ? await store().transactionById(id) : null;
    if (!charge) return badRequest("transactionId must name a charge");
    const stream = chargeStream(charge, today(c));
    const outcome = await store().run(addBill, {
      transaction_id: id,
      ...(stream ? { stream } : {}),
    });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId }) : badRequest(outcome.message);
  });

  return app;
};

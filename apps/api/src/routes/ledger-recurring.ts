import { addDays, type IsoDate, setBill, streamsToMark } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { parseDecision, parseStreamKey } from "./ledger-input-daily.ts";
import { badRequest } from "./ledger-respond.ts";

const SNAPSHOT_DAYS = 400;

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
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
    const transactionId = text(body?.transactionId);
    const billId = text(body?.billId);
    const isBill = body?.isBill;
    if (typeof isBill !== "boolean" || (!transactionId && !billId))
      return badRequest("give transactionId or billId, and isBill true or false");
    const ledger = store();
    const day = today(c);
    const charge = transactionId ? await ledger.transactionById(transactionId) : null;
    if (transactionId && !charge) return badRequest("transactionId must name a charge");
    const snapshot = await ledger.snapshot(addDays(day, -SNAPSHOT_DAYS), day);
    const streams = streamsToMark(
      snapshot,
      day,
      { ...(charge ? { charge } : {}), ...(billId ? { billId } : {}) },
      isBill,
    );
    const outcome = await ledger.run(setBill, {
      ...(transactionId ? { transaction_id: transactionId } : {}),
      ...(billId ? { bill_id: billId } : {}),
      is_bill: isBill,
      streams,
    });
    return outcome.ok ? c.json({ changeId: outcome.plan.changeId }) : badRequest(outcome.message);
  });

  return app;
};

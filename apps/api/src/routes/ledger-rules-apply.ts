import { isTransactionState, todayIso } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { DEPENDS } from "../db/write/preview.ts";
import { optionalString, plainObject } from "../parse.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Bank statement names run long, so this is above the limit for a typed merchant.
const MAX_BANK_MERCHANT = 1000;

export const ledgerRulesApplyRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.post("/rules/apply", async (c) => {
    // Only an empty body means "no options". A bad one must not widen to every rule.
    const body = (await c.req.text()) ? plainObject(await c.req.json().catch(() => null)) : {};
    if (!body) return badRequest("Body must be a JSON object");
    const ruleId = optionalString(body, "ruleId");
    if (ruleId === null) return badRequest("ruleId must be a string");
    const today =
      typeof body.today === "string" && DATE.test(body.today)
        ? body.today
        : todayIso(new Date(), "UTC");
    const outcome = await store().applyRuleToExisting(ruleId ?? null, today);
    if (!outcome.ok) return notFound("rule");
    return c.json({ before: outcome.before, after: outcome.after });
  });

  app.post("/rules/restore", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { rows?: unknown } | null;
    if (!Array.isArray(body?.rows) || !body.rows.every(isTransactionState))
      return badRequest("rows must list transaction states");
    // No fixed row cap, because Undo of a broad rule sends every row it changed. Each id once,
    // and the command refuses unknown ids, so the list is never longer than the ledger.
    if (new Set(body.rows.map((r) => r.id)).size !== body.rows.length)
      return badRequest("each id may appear once");
    if (body.rows.some((r) => r.merchant.length > MAX_BANK_MERCHANT))
      return badRequest(`merchant must be at most ${MAX_BANK_MERCHANT} characters`);
    const tags = new Set((await store().tags()).map((t) => t.id));
    if (body.rows.some((r) => r.tagIds?.some((id) => !tags.has(id))))
      return badRequest("tag not found");
    try {
      const outcome = await store().restoreStates(body.rows);
      return outcome.ok ? c.json({ ok: true }) : badRequest(outcome.message);
    } catch (e) {
      if (!(e instanceof Error && e.message.includes("FOREIGN KEY"))) throw e;
      return Response.json({ error: DEPENDS }, { status: 409 });
    }
  });

  return app;
};

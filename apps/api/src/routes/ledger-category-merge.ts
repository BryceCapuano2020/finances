import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

export const ledgerCategoryMergeRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.post("/categories/:id/merge", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { intoId?: unknown } | null;
    if (typeof body?.intoId !== "string") return badRequest("body needs intoId");
    const outcome = await store().mergeCategory(c.req.param("id"), body.intoId);
    if (outcome === "same") return badRequest("a category cannot merge into itself");
    if (outcome === "kind") return badRequest("categories must be the same type");
    return outcome === "missing" ? notFound("category") : Response.json({ ok: true });
  });

  return app;
};

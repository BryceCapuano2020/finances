import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { boundedInt } from "../parse.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

const parseLimit = boundedInt({ min: 1, max: 200, fallback: 50 });
const parseCursor = boundedInt({ min: 1, max: Number.MAX_SAFE_INTEGER, fallback: 0 });

const conflict = (error: string, rows: unknown[] = []) =>
  Response.json({ error, rows }, { status: 409 });

export const changeRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/changes", async (c) => {
    const limit = parseLimit(c.req.query("limit"));
    const before = parseCursor(c.req.query("before"));
    if (limit === null) return badRequest("limit must be an integer from 1 to 200");
    if (before === null) return badRequest("before must be a cursor from a previous page");
    return c.json(await store().changes(before || null, limit));
  });

  app.post("/changes/:id/undo", async (c) => {
    const outcome = await store().undoChange(c.req.param("id"), c.req.query("dryRun") === "1");
    switch (outcome.kind) {
      case "missing":
        return notFound("change");
      case "sync":
        return badRequest("sync changes cannot be undone");
      case "undone":
        return conflict("change was already undone");
      case "stale":
        return conflict("a later change edited the same fields", outcome.rows);
      case "preview":
        return c.json({ rows: outcome.rows });
      case "done":
        return c.json(outcome.batch);
    }
  });

  return app;
};

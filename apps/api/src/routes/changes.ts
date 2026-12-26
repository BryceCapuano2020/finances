import { type ChangeFilter, OBJECT_KINDS, RELINK } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger } from "../db/ledger.ts";
import { DEPENDS, ROW_CHANGED } from "../db/write/preview.ts";
import { boundedInt, isoDate, stringList } from "../parse.ts";
import { emitFor } from "../telemetry/context.ts";
import { badRequest, notFound } from "./ledger-respond.ts";

const parseLimit = boundedInt({ min: 1, max: 200, fallback: 50 });
const parseCursor = boundedInt({ min: 1, max: Number.MAX_SAFE_INTEGER, fallback: 0 });

const parseIds = stringList({ max: 200 });

const conflict = (error: string, rows: unknown[] = []) =>
  Response.json({ error, rows }, { status: 409 });

type Query = (name: string) => string | undefined;

const parseFilter = (query: Query): ChangeFilter | null => {
  const [from, to] = [query("from"), query("to")];
  if ((from !== undefined && !isoDate(from)) || (to !== undefined && !isoDate(to))) return null;
  const [kind, id] = [query("object"), query("id")];
  const known = OBJECT_KINDS.find((k) => k === kind);
  if ((kind === undefined) !== (id === undefined) || (kind !== undefined && !known)) return null;
  const object = known && id ? { kind: known, id } : undefined;
  const filter = {
    object,
    connection: query("connection"),
    tool: query("tool"),
    sessionId: query("session"),
    from,
    to,
  };
  return Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined));
};

export const changeRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();

  app.get("/changes", async (c) => {
    const limit = parseLimit(c.req.query("limit"));
    const before = parseCursor(c.req.query("before"));
    const filter = parseFilter((name) => c.req.query(name));
    if (limit === null) return badRequest("limit must be an integer from 1 to 200");
    if (before === null) return badRequest("before must be a cursor from a previous page");
    if (filter === null)
      return badRequest(
        "from and to must be dates like 2030-01-31, and object needs a known kind and an id",
      );
    return c.json(await store().changes(before || null, limit, filter));
  });

  app.post("/changes/sessions/:id/undo", async (c) => {
    const outcome = await store().undoSession(c.req.param("id"));
    switch (outcome.kind) {
      case "missing":
        return notFound("session");
      case "relink":
        return conflict(RELINK);
      case "sync":
        return badRequest("undo sync runs from Connections");
      case "undone":
        return conflict("session was already undone");
      case "stale":
        return conflict(
          outcome.depends
            ? DEPENDS
            : outcome.raced
              ? ROW_CHANGED
              : "later changes edited every row of the session",
          outcome.rows,
        );
      case "done":
        emitFor(c.env, "undo.batch", {
          kind: "session",
          rows: outcome.batches.reduce((n, b) => n + b.rows.length, 0),
        });
        return c.json({ batches: outcome.batches, skipped: outcome.skipped });
    }
  });

  app.post("/changes/group/undo", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = parseIds(body?.ids);
    if (!ids) return badRequest("ids must be a list of 1 to 200 change ids");
    const outcome = await store().undoGroup(ids);
    switch (outcome.kind) {
      case "missing":
        return notFound("change");
      case "relink":
        return conflict(RELINK);
      case "sync":
        return badRequest("undo the sync run");
      case "undone":
        return conflict("changes were already undone");
      case "stale":
        return conflict(
          outcome.depends
            ? DEPENDS
            : outcome.raced
              ? ROW_CHANGED
              : "later changes edited the same fields",
          outcome.rows,
        );
      case "preview":
        return badRequest("group undo has no preview here");
      case "done":
        emitFor(c.env, "undo.batch", { kind: "group", rows: outcome.batch.rows.length });
        return c.json({ ...outcome.batch, skipped: outcome.skipped });
    }
  });

  app.post("/changes/:id/undo", async (c) => {
    const outcome = await store().undoChange(c.req.param("id"), c.req.query("dryRun") === "1");
    switch (outcome.kind) {
      case "missing":
        return notFound("change");
      case "relink":
        return conflict(RELINK);
      case "sync":
        return badRequest("undo the sync run");
      case "undone":
        return conflict("change was already undone");
      case "stale":
        return conflict(
          outcome.depends
            ? DEPENDS
            : outcome.raced
              ? ROW_CHANGED
              : "a later change edited the same fields",
          outcome.rows,
        );
      case "preview":
        return c.json({ rows: outcome.rows, skipped: outcome.skipped });
      case "done":
        emitFor(c.env, "undo.batch", { kind: "change", rows: outcome.batch.rows.length });
        return c.json({ ...outcome.batch, skipped: outcome.skipped });
    }
  });

  return app;
};

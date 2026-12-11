import type { IsoDate, SourceName } from "@finances/core";
import { Hono } from "hono";
import type { OverridableLedger, TransactionOverride } from "../db/ledger.ts";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

const isDate = (value: string | undefined): value is IsoDate =>
  value !== undefined &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const parseRange = (from: string | undefined, to: string | undefined) =>
  isDate(from) && isDate(to) && from <= to ? { from, to } : null;

const parseLimit = (raw: string | undefined) => {
  if (raw === undefined) return DEFAULT_LIMIT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_LIMIT ? n : null;
};

const parseOverride = (body: unknown): TransactionOverride | null => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { categoryId, notes, reviewed, ...rest } = body as Record<string, unknown>;
  const valid =
    Object.keys(rest).length === 0 &&
    (categoryId === undefined || typeof categoryId === "string") &&
    (notes === undefined || typeof notes === "string") &&
    (reviewed === undefined || typeof reviewed === "boolean");
  const present = [categoryId, notes, reviewed].some((v) => v !== undefined);
  return valid && present ? (body as TransactionOverride) : null;
};

const syncSources: SourceName[] = ["monarch", "snaptrade"];

export const ledgerRoutes = (store: () => OverridableLedger) => {
  const app = new Hono();
  const bad = (message: string) => Response.json({ error: message }, { status: 400 });
  const missing = (message: string) => Response.json({ error: message }, { status: 404 });

  app.get("/accounts", async (c) => c.json(await store().accounts()));

  app.get("/transactions", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"));
    if (!range) return bad("from and to must be YYYY-MM-DD with from <= to");
    const limit = parseLimit(c.req.query("limit"));
    if (limit === null) return bad(`limit must be an integer from 1 to ${MAX_LIMIT}`);
    const accountId = c.req.query("accountId");
    return c.json(await store().transactions({ ...range, limit, ...(accountId && { accountId }) }));
  });

  app.patch("/transactions/:id", async (c) => {
    const override = parseOverride(await c.req.json().catch(() => null));
    if (!override) return bad("body must set categoryId, notes or reviewed");
    return (await store().setOverride(c.req.param("id"), override))
      ? c.json({ ok: true })
      : missing("transaction not found");
  });

  app.get("/snapshot", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"));
    if (!range) return bad("from and to must be YYYY-MM-DD with from <= to");
    return c.json(await store().snapshot(range.from, range.to));
  });

  app.get("/net-worth", async (c) => {
    const range = parseRange(c.req.query("from"), c.req.query("to"));
    if (!range) return bad("from and to must be YYYY-MM-DD with from <= to");
    return c.json(await store().netWorth(range.from, range.to));
  });

  app.get("/insights", async (c) => c.json(await store().insights()));

  app.post("/insights/:key/dismiss", async (c) =>
    (await store().dismissInsight(c.req.param("key")))
      ? c.json({ ok: true })
      : missing("insight not found"),
  );

  app.get("/sync-status", async (c) => {
    const ledger = store();
    const runs = await Promise.all(syncSources.map((s) => ledger.lastSync(s)));
    return c.json(Object.fromEntries(syncSources.map((s, i) => [s, runs[i]])));
  });

  return app;
};

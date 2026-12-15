import { type DbCost, emptyDbCost, formatServerTiming, type RequestPoint } from "@finances/core";
import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";
import type { Env } from "../env.ts";
import type { MetricsSink } from "./sink.ts";
import { tenantFor } from "./tenant.ts";
import { inSpan } from "./tracing.ts";

const routeLabel = (c: Context) => `${c.req.method} ${routePath(c, -1)}`;

const serverTiming = (cost: DbCost, wallMs: number) =>
  formatServerTiming([
    { name: "db", dur: cost.dbMs, desc: `${cost.queries} queries` },
    { name: "rows", dur: cost.rowsRead, desc: "read" },
    { name: "app", dur: wallMs },
  ]);

const requestPoint = (c: Context, cost: DbCost, wallMs: number): RequestPoint => ({
  ...cost,
  kind: "request",
  route: routeLabel(c),
  method: c.req.method,
  status: c.res.status,
  wallMs,
});

export const requestMetrics =
  (meter: { env: Env; cost: DbCost }, sink: MetricsSink): MiddlewareHandler<{ Bindings: Env }> =>
  async (c, next) => {
    Object.assign(meter.cost, emptyDbCost());
    c.env = meter.env;
    const started = performance.now();
    await inSpan(c, c.req.method, async (rename) => {
      await next();
      rename(routeLabel(c));
    });
    try {
      const wallMs = performance.now() - started;
      c.header("Server-Timing", serverTiming(meter.cost, wallMs), { append: true });
      sink.write(requestPoint(c, meter.cost, wallMs), tenantFor(c));
    } catch {
      return;
    }
  };

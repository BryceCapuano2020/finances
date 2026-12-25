import { type DbCost, emptyDbCost, formatServerTiming, outcomeOfStatus } from "@finances/core";
import type { Context, MiddlewareHandler } from "hono";
import { routePath } from "hono/route";
import { unguarded } from "../db/write/guarded.ts";
import type { Env } from "../env.ts";
import { bindTelemetry } from "./context.ts";
import { idsFrom, TRACE_HEADER } from "./ids.ts";
import { createTelemetry, type WriteLine } from "./logger.ts";
import { requestPoint } from "./request-point.ts";
import type { MetricsSink } from "./sink.ts";
import { tenantFor } from "./tenant.ts";
import { inSpan } from "./tracing.ts";

const routeLabel = (c: Context) => `${c.req.method} ${routePath(c, -1)}`;

const serverTiming = (cost: DbCost, wallMs: number) =>
  formatServerTiming([
    { name: "db", dur: cost.dbMs, desc: `${cost.queries} queries` },
    { name: "app", dur: wallMs },
  ]);

export const requestMetrics =
  (
    meter: { env: Env; cost: DbCost },
    sink: MetricsSink,
    write?: WriteLine,
  ): MiddlewareHandler<{ Bindings: Env }> =>
  async (c, next) => {
    Object.assign(meter.cost, emptyDbCost());
    c.env = meter.env;
    const telemetry = bindTelemetry(
      createTelemetry(idsFrom(c.req.raw.headers), write),
      meter.env,
      meter.env.DB,
      meter.env.DB && unguarded(meter.env.DB),
    );
    const started = performance.now();
    await inSpan(
      c,
      c.req.method,
      async (rename) => {
        await next();
        rename(routeLabel(c));
      },
      { traceId: telemetry.traceId },
    );
    try {
      const wallMs = performance.now() - started;
      const status = c.res.status;
      c.header("Server-Timing", serverTiming(meter.cost, wallMs), { append: true });
      c.header(TRACE_HEADER, telemetry.traceId);
      sink.write(
        requestPoint({
          ...meter.cost,
          route: routeLabel(c),
          method: c.req.method,
          status,
          wallMs,
          traceId: telemetry.traceId,
        }),
        tenantFor(c),
      );
      telemetry.emit("request.done", {
        route: routeLabel(c),
        status,
        wallMs: Math.round(wallMs),
        queries: meter.cost.queries,
        outcome: outcomeOfStatus(status),
      });
    } catch {
      return;
    }
  };

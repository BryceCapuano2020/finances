import { asClientError, type ClientErrorPoint } from "@finances/core";
import { Hono } from "hono";
import { MAX_POINTS, parseActionPoints } from "../telemetry/action-points.ts";
import { emitFor } from "../telemetry/context.ts";
import type { MetricsSink } from "../telemetry/sink.ts";
import { tenantFor } from "../telemetry/tenant.ts";

const MAX_BODY_BYTES = 16_384;

const readJson = async (request: Request): Promise<unknown> => {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return null;
  const text = await request.text();
  return text.length > MAX_BODY_BYTES ? null : JSON.parse(text);
};

const readJsonQuietly = (request: Request) => readJson(request).catch(() => null);

const clientErrors = (body: unknown): ClientErrorPoint[] =>
  Array.isArray(body)
    ? body
        .slice(0, MAX_POINTS)
        .map(asClientError)
        .filter((p): p is ClientErrorPoint => p !== null)
    : [];

export const metricsRoutes = (sink: MetricsSink) =>
  new Hono().post("/", async (c) => {
    const tenant = tenantFor(c);
    const body = await readJsonQuietly(c.req.raw);
    for (const point of parseActionPoints(body)) {
      emitFor(c.env, "action.done", {
        action: point.action,
        durationMs: point.durationMs,
        settledMs: point.settledMs,
        requests: point.requests,
        serverMs: point.serverMs,
        backgroundRequests: point.backgroundRequests ?? 0,
      });
      sink.write(point, tenant);
    }
    for (const point of clientErrors(body)) {
      const { kind: _kind, sessionId, traceId, ...fields } = point;
      emitFor(c.env, "client.error", fields, {
        ...(sessionId && { sessionId }),
        ...(traceId && { traceId }),
      });
      sink.write(point, tenant);
    }
    return c.body(null, 204);
  });

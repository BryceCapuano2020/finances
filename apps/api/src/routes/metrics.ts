import { Hono } from "hono";
import { parseActionPoints } from "../telemetry/action-points.ts";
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

export const metricsRoutes = (sink: MetricsSink) =>
  new Hono().post("/", async (c) => {
    const tenant = tenantFor(c);
    for (const point of parseActionPoints(await readJsonQuietly(c.req.raw)))
      sink.write(point, tenant);
    return c.body(null, 204);
  });

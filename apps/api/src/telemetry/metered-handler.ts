import { outcomeOfStatus, SINGLE_TENANT } from "@finances/core";
import type { Env } from "../env.ts";
import { bindTelemetry } from "./context.ts";
import { idsFrom } from "./ids.ts";
import { createTelemetry } from "./logger.ts";
import { meterEnv } from "./meter-env.ts";
import { requestPoint } from "./request-point.ts";
import { metricsSink } from "./sink.ts";

type Fetch = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

export const meteredHandler =
  (route: string, handle: Fetch): Fetch =>
  async (request, env, ctx) => {
    const meter = meterEnv(env);
    const telemetry = bindTelemetry(
      createTelemetry(idsFrom(request.headers)),
      meter.env,
      meter.env.DB,
    );
    const started = performance.now();
    const response = await handle(request, meter.env, ctx);
    try {
      const wallMs = performance.now() - started;
      const label = `${request.method} ${route}`;
      telemetry.emit("request.done", {
        route: label,
        status: response.status,
        wallMs: Math.round(wallMs),
        queries: meter.cost.queries,
        outcome: outcomeOfStatus(response.status),
      });
      metricsSink(env.METRICS).write(
        requestPoint({
          ...meter.cost,
          route: label,
          method: request.method,
          status: response.status,
          wallMs,
          traceId: telemetry.traceId,
        }),
        SINGLE_TENANT,
      );
    } catch {
      return response;
    }
    return response;
  };

import { SINGLE_TENANT } from "@finances/core";
import type { Env } from "../env.ts";
import { meterEnv } from "./meter-env.ts";
import { requestPoint } from "./request-point.ts";
import { metricsSink } from "./sink.ts";

type Fetch = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

export const meteredHandler =
  (route: string, handle: Fetch): Fetch =>
  async (request, env, ctx) => {
    const meter = meterEnv(env);
    const started = performance.now();
    const response = await handle(request, meter.env, ctx);
    try {
      metricsSink(env.METRICS).write(
        requestPoint({
          ...meter.cost,
          route: `${request.method} ${route}`,
          method: request.method,
          status: response.status,
          wallMs: performance.now() - started,
        }),
        SINGLE_TENANT,
      );
    } catch {
      return response;
    }
    return response;
  };

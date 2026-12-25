import { type OutcomeLabel, todayIso } from "@finances/core";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { type AccessConfig, accessConfig, accessGuard } from "./access.ts";
import { syncThenCheck } from "./checks/run.ts";
import { sameOriginWrites } from "./csrf.ts";
import {
  eraseRoutes,
  holdAssistantsWhileErasing,
  holdWritesWhileErasing,
} from "./data/erase-routes.ts";
import { dataRoutes } from "./data/routes.ts";
import { d1Ledger } from "./db/ledger.ts";
import type { Env } from "./env.ts";
import { authorizeRoutes } from "./mcp/authorize.ts";
import { withMcp } from "./mcp/provider.ts";
import { pruneMcp } from "./mcp/prune.ts";
import { TOOLS } from "./mcp/registry.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { ledgerRoutes } from "./routes/ledger.ts";
import { metricsRoutes } from "./routes/metrics.ts";
import { monarchAuthRoutes, monarchSource } from "./sources/monarch/index.ts";
import { plaidRoutes, plaidService, plaidSource, plaidWebhook } from "./sources/plaid/index.ts";
import { unlessErasing } from "./sources/plaid/locks.ts";
import { syncPrices } from "./sources/tiingo/index.ts";
import { staticMiss } from "./static-miss.ts";
import { runSync } from "./sync.ts";
import { bindTelemetry } from "./telemetry/context.ts";
import { createTelemetry } from "./telemetry/logger.ts";
import { meterEnv } from "./telemetry/meter-env.ts";
import { requestMetrics } from "./telemetry/request-metrics.ts";
import { metricsSink } from "./telemetry/sink.ts";

const monarchOn = (env: Env) => env.MONARCH_ENABLED === "true";

export const sourcesFor = (env: Env) => [
  plaidSource(env),
  ...(monarchOn(env) ? [monarchSource(env)] : []),
];

export const buildApp = (env: Env, access: (env: Env) => AccessConfig | null = accessConfig) => {
  const meter = meterEnv(env);
  const sink = metricsSink(env.METRICS);
  const app = new Hono<{ Bindings: Env }>()
    .use(requestMetrics(meter, sink))
    .use(secureHeaders())
    .use(accessGuard(access))
    .use(sameOriginWrites((e: Env) => e.APP_ORIGIN))
    .use("/api/*", holdWritesWhileErasing)
    .get("/health", (c) => c.json({ ok: true }))
    .route("/oauth", authorizeRoutes())
    .route("/api/connections", connectionRoutes())
    .route("/api/data", dataRoutes())
    .route("/api/data", eraseRoutes(access))
    .route("/api/metrics", metricsRoutes(sink))
    .route(
      "/api",
      ledgerRoutes(() =>
        d1Ledger(meter.env.DB, undefined, undefined, undefined, undefined, env.APP_TIME_ZONE),
      ),
    )
    .route("/api/plaid", plaidRoutes())
    .route("/webhooks/plaid", plaidWebhook());
  return monarchOn(env) ? app.route("/auth/monarch", monarchAuthRoutes()) : app;
};

const scheduledJobs = (env: Env, at: Date) => {
  const today = todayIso(new Date(), env.APP_TIME_ZONE);
  const ledger = d1Ledger(env.DB);
  return {
    sync: () =>
      unlessErasing(env.DB, new Date(), () =>
        syncThenCheck({ db: env.DB, ledger, at, timeZone: env.APP_TIME_ZONE }, () =>
          runSync(ledger, sourcesFor(env), today),
        ),
      ).then(() => undefined),
    prices: () => syncPrices(env, env.DB, today).then(() => undefined),
    mcp: () => pruneMcp(env.DB, new Date()),
  };
};

export const runScheduled = async (
  env: Env,
  jobs?: Record<string, () => Promise<void>>,
  at = new Date(),
) => {
  const scoped = meterEnv(env).env;
  const telemetry = bindTelemetry(
    createTelemetry({ traceId: crypto.randomUUID() }),
    scoped,
    scoped.DB,
  );
  let items = 0;
  let outcome: OutcomeLabel = "ok";
  try {
    const results = await Promise.allSettled(
      Object.values(jobs ?? scheduledJobs(scoped, at)).map((job) => job()),
    );
    items = results.length;
    for (const r of results)
      if (r.status === "rejected") {
        outcome = "error";
        console.error("scheduled job failed", r.reason);
      }
  } catch (e) {
    outcome = "error";
    console.error("scheduled run failed", e);
  } finally {
    telemetry.emit("cron.run", { items, outcome });
  }
};

const worker = withMcp(
  async (request, env, ctx) => buildApp(env).fetch(request, env, ctx),
  TOOLS,
  (env, ledger, waitUntil) => plaidService(env, {}, ledger, waitUntil),
);

export default {
  fetch: (request, env, ctx) =>
    staticMiss(request, env.ASSETS) ??
    holdAssistantsWhileErasing(request, env.DB, () => worker(request, env, ctx)),
  scheduled: async (event, env, ctx) => {
    ctx.waitUntil(runScheduled(env, undefined, new Date(event.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;

import { todayIso } from "@finances/core";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { accessConfig, accessGuard } from "./access.ts";
import { sameOriginWrites } from "./csrf.ts";
import { d1Ledger } from "./db/ledger.ts";
import type { Env } from "./env.ts";
import { ledgerRoutes } from "./routes/ledger.ts";
import { monarchAuthRoutes, monarchSource } from "./sources/monarch/index.ts";
import { plaidRoutes, plaidSource, plaidWebhook } from "./sources/plaid/index.ts";
import { snaptradeAuthRoutes, snaptradeSource } from "./sources/snaptrade/index.ts";
import { syncPrices } from "./sources/tiingo/index.ts";
import { runSync } from "./sync.ts";

const monarchOn = (env: Env) => env.MONARCH_ENABLED === "true";

export const sourcesFor = (env: Env) => [
  plaidSource(env),
  ...(monarchOn(env) ? [monarchSource(env)] : []),
  snaptradeSource(env),
];

export const buildApp = (env: Env) => {
  const app = new Hono<{ Bindings: Env }>()
    .use(secureHeaders())
    .use(accessGuard(accessConfig))
    .use(sameOriginWrites((e: Env) => e.APP_ORIGIN))
    .get("/health", (c) => c.json({ ok: true }))
    .route(
      "/api",
      ledgerRoutes(() => d1Ledger(env.DB)),
    )
    .route("/api/plaid", plaidRoutes())
    .route("/webhooks/plaid", plaidWebhook())
    .route("/auth/snaptrade", snaptradeAuthRoutes());
  return monarchOn(env) ? app.route("/auth/monarch", monarchAuthRoutes()) : app;
};

const scheduledJobs = (env: Env) => {
  const today = todayIso(new Date(), env.APP_TIME_ZONE);
  return {
    sync: () => runSync(d1Ledger(env.DB), sourcesFor(env), today),
    prices: () => syncPrices(env, env.DB, today).then(() => undefined),
  };
};

export const runScheduled = async (
  env: Env,
  jobs: { sync: () => Promise<void>; prices: () => Promise<void> } = scheduledJobs(env),
) => {
  const results = await Promise.allSettled([jobs.sync(), jobs.prices()]);
  for (const r of results)
    if (r.status === "rejected") console.error("scheduled job failed", r.reason);
};

export default {
  fetch: (request, env, ctx) => buildApp(env).fetch(request, env, ctx),
  scheduled: async (_event, env, ctx) => {
    ctx.waitUntil(runScheduled(env));
  },
} satisfies ExportedHandler<Env>;

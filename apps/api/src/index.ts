import { todayIso } from "@finances/core";
import { Hono } from "hono";
import { type AccessVariables, accessConfig, accessGuard } from "./access.ts";
import { d1Baseline } from "./db/baseline.ts";
import { d1Ledger } from "./db/ledger.ts";
import { d1Spend } from "./db/spend.ts";
import type { Env } from "./env.ts";
import { baselineRoutes } from "./routes/baseline.ts";
import { ledgerRoutes } from "./routes/ledger.ts";
import { llmRoutes } from "./routes/llm.ts";
import { monarchAuthRoutes, monarchSource } from "./sources/monarch/index.ts";
import { plaidRoutes, plaidSource, plaidWebhook } from "./sources/plaid/index.ts";
import { snaptradeAuthRoutes, snaptradeSource } from "./sources/snaptrade/index.ts";
import { runSync } from "./sync.ts";

const monarchOn = (env: Env) => env.MONARCH_ENABLED === "true";

export const sourcesFor = (env: Env) => [
  plaidSource(env),
  ...(monarchOn(env) ? [monarchSource(env)] : []),
  snaptradeSource(env),
];

export const buildApp = (env: Env) => {
  const app = new Hono<{ Bindings: Env; Variables: AccessVariables }>()
    .use(accessGuard(accessConfig))
    .get("/health", (c) => c.json({ ok: true }))
    .route(
      "/api",
      ledgerRoutes(() => d1Ledger(env.DB)),
    )
    .route(
      "/api/baseline",
      baselineRoutes(
        () => d1Baseline(env.DB),
        () => d1Spend(env.DB),
      ),
    )
    .route(
      "/api/llm",
      llmRoutes(() => d1Spend(env.DB)),
    )
    .route("/api/plaid", plaidRoutes())
    .route("/webhooks/plaid", plaidWebhook())
    .route("/auth/snaptrade", snaptradeAuthRoutes());
  return monarchOn(env) ? app.route("/auth/monarch", monarchAuthRoutes()) : app;
};

export default {
  fetch: (request, env, ctx) => buildApp(env).fetch(request, env, ctx),
  scheduled: async (_event, env, ctx) => {
    ctx.waitUntil(runSync(d1Ledger(env.DB), sourcesFor(env), todayIso()));
  },
} satisfies ExportedHandler<Env>;

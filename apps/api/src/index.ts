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

export default {
  fetch: (request, env, ctx) => buildApp(env).fetch(request, env, ctx),
  scheduled: async (_event, env, ctx) => {
    ctx.waitUntil(
      runSync(d1Ledger(env.DB), sourcesFor(env), todayIso(new Date(), env.APP_TIME_ZONE)),
    );
  },
} satisfies ExportedHandler<Env>;

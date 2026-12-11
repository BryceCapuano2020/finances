import { Hono } from "hono";
import { accessConfig, accessGuard } from "./access.ts";
import { d1Baseline } from "./db/baseline.ts";
import { d1Ledger } from "./db/ledger.ts";
import { d1Spend } from "./db/spend.ts";
import type { Env } from "./env.ts";
import { baselineRoutes } from "./routes/baseline.ts";
import { ledgerRoutes } from "./routes/ledger.ts";
import { llmRoutes } from "./routes/llm.ts";
import { monarchAuthRoutes, monarchSource } from "./sources/monarch/index.ts";
import { snaptradeAuthRoutes, snaptradeSource } from "./sources/snaptrade/index.ts";
import { runSync } from "./sync.ts";

let env: Env;

const app = new Hono<{ Bindings: Env }>();

app.use(async (c, next) => {
  env = c.env;
  await next();
});

app.use(accessGuard(() => accessConfig(env)));

app.get("/health", (c) => c.json({ ok: true }));
app.route(
  "/api",
  ledgerRoutes(() => d1Ledger(env.DB)),
);
app.route(
  "/api/baseline",
  baselineRoutes(
    () => d1Baseline(env.DB),
    () => env.BASELINE_TOKEN,
    () => d1Spend(env.DB),
  ),
);
app.route(
  "/api/llm",
  llmRoutes(() => d1Spend(env.DB)),
);
app.route("/auth/monarch", monarchAuthRoutes());
app.route("/auth/snaptrade", snaptradeAuthRoutes());

export default {
  fetch: app.fetch,
  scheduled: async (_event, e, ctx) => {
    const today = new Date().toISOString().slice(0, 10);
    ctx.waitUntil(runSync(d1Ledger(e.DB), [monarchSource(e), snaptradeSource(e)], today));
  },
} satisfies ExportedHandler<Env>;

export { app };

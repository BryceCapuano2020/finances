import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from "jose";
import { beforeEach, expect, it, vi } from "vitest";
import "../cloudflare-workers.ts";
import type { Env } from "../../src/env.ts";
import { testD1 } from "../d1.ts";
import { testWorker } from "../mcp-worker.ts";
import { executionCtx, fakePlaid, plaidEnv, seedItem } from "../plaid/fake.ts";

const seen = vi.hoisted(() => ({ resolved: false, through: 0, around: [] as string[] }));

vi.mock("../../src/store/asker.ts", async (load) => ({
  ...(await load<typeof import("../../src/store/asker.ts")>()),
  envFor: (env: { DB: D1Database }) => ({
    ...env,
    DB: {
      prepare: (sql: string) => {
        seen.resolved = true;
        try {
          return env.DB.prepare(sql);
        } finally {
          seen.resolved = false;
        }
      },
      batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
    } as unknown as D1Database,
  }),
}));

const { default: worker, buildApp, runScheduled } = await import("../../src/index.ts");
const { TOOLS } = await import("../../src/mcp/registry.ts");
const { plaidWebhook } = await import("../../src/sources/plaid/webhook.ts");

const watched = (db = testD1()) =>
  ({
    prepare: (sql: string) => {
      if (seen.resolved) seen.through++;
      else seen.around.push(sql);
      return db.prepare(sql);
    },
    batch: (statements: D1PreparedStatement[]) => db.batch(statements),
  }) as unknown as D1Database;

const unread = () => {
  seen.through = 0;
  seen.around.length = 0;
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  unread();
});

it("reads the store through the asker on every web route", async () => {
  const env = { ...plaidEnv(watched()), MONARCH_ENABLED: "true", APP_ORIGIN: "http://localhost" };
  const app = () => buildApp(env as Env, () => ({ verify: async () => true }));
  const jwt = new UnsecuredJWT({ email: "someone@example.test" }).encode();
  const routes = new Set(
    app()
      .routes.filter((r) => !r.path.includes("*") && r.path !== "/webhooks/plaid")
      .map((r) => `${r.method === "ALL" ? "GET" : r.method} ${r.path.replace(/:\w+/g, "x")}`),
  );
  vi.stubGlobal("fetch", async () => new Response("no network", { status: 500 }));
  for (const route of routes) {
    const [method = "", path] = route.split(" ");
    await app().fetch(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          "cf-access-jwt-assertion": jwt,
          origin: "http://localhost",
          "content-type": "application/json",
        },
        ...(method === "GET" ? {} : { body: "{}" }),
      }),
      env,
      executionCtx().ctx,
    );
  }
  vi.unstubAllGlobals();
  expect(routes.size).toBeGreaterThan(40);
  expect(seen.through).toBeGreaterThan(40);
  expect(seen.around).toEqual([]);
});

it("reads the store through the asker for assistants, from approval through a call to each tool", async () => {
  const worker = await testWorker({ DB: watched() });
  unread();
  const { access_token } = await worker.tokenFor("ledger:read ledger:write");
  for (const { name } of TOOLS)
    await worker.rpc(access_token, "tools/call", { name, arguments: {} });
  expect(seen.through).toBeGreaterThan(TOOLS.length);
  expect(seen.around).toEqual([]);
});

it("reads the store through the asker on the schedule", async () => {
  await runScheduled(plaidEnv(watched()));
  expect(seen.through).toBeGreaterThan(0);
  expect(seen.around).toEqual([]);
});

it("reads the store through the asker for a bank webhook", async () => {
  const now = new Date("2030-11-10T12:00:00Z");
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const key = { ...(await exportJWK(publicKey)), alg: "ES256", expired_at: null };
  const body = JSON.stringify({
    webhook_type: "TRANSACTIONS",
    webhook_code: "SYNC_UPDATES_AVAILABLE",
    item_id: "item-1",
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const token = await new SignJWT({ request_body_sha256: Buffer.from(digest).toString("hex") })
    .setProtectedHeader({ alg: "ES256", kid: "kid-asker-01" })
    .setIssuedAt(now.getTime() / 1000)
    .sign(privateKey);
  const db = testD1();
  await seedItem(db);
  const { fetchFn } = fakePlaid({ "/webhook_verification_key/get": { key } });
  const exec = executionCtx();
  await plaidWebhook({ fetch: fetchFn, now: () => now }).request(
    "/",
    { method: "POST", body, headers: { "plaid-verification": token } },
    plaidEnv(watched(db)),
    exec.ctx,
  );
  await exec.done();
  expect(seen.through).toBeGreaterThan(0);
  expect(seen.around).toEqual([]);
});

const root = fileURLToPath(new URL("../../", import.meta.url));

const naming = (pattern: RegExp, dir = "src") =>
  readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => join(dir, file))
    .filter((file) => pattern.test(readFileSync(join(root, file), "utf8")))
    .sort();

it("has no way into the Worker that these trials do not know", () => {
  expect(Object.keys(worker).sort()).toEqual(["fetch", "scheduled"]);
  expect(
    naming(/ExportedHandler|new OAuthProvider|\bqueue\s*[:(]|WorkerEntrypoint|DurableObject\b/),
  ).toEqual(["src/index.ts", "src/mcp/provider.ts"]);
  expect(naming(/\.DB\b|\bDB:/, "src/mcp/tools")).toEqual([]);
});

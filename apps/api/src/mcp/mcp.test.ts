import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { beforeEach, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { testKV } from "../../test/kv.ts";
import { d1Ledger } from "../db/ledger.ts";
import type { Env } from "../env.ts";

const { default: worker, buildApp } = await import("../index.ts");

const ORIGIN = "http://localhost:8787";
const REDIRECT = "http://localhost:6274/callback";
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };

let env: Env;
beforeEach(async () => {
  env = {
    DB: testD1(),
    OAUTH_KV: testKV(),
    APP_ORIGIN: ORIGIN,
    MCP_SPIKE_AUTO_APPROVE: "true",
  } as unknown as Env;
  await d1Ledger(env.DB).upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);
});

const call = (path: string, init: RequestInit = {}, origin = ORIGIN) => {
  const request = new Request(`${origin}${path}`, init);
  request.headers.set("host", new URL(origin).host);
  return worker.fetch(request, env, ctx as unknown as ExecutionContext);
};

const form = (body: Record<string, string>) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(body).toString(),
});

const register = async () => {
  const res = await call("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Spike client",
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
};

const tokenFor = async (scope: string) => {
  const clientId = await register();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope,
    state: "s1",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: `${ORIGIN}/mcp`,
  });
  const authorized = await call(`/oauth/authorize?${query}`);
  expect(authorized.status).toBe(302);
  const code = new URL(authorized.headers.get("location") ?? "").searchParams.get("code") ?? "";
  const res = await call(
    "/oauth/token",
    form({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id: clientId,
      code_verifier: verifier,
      resource: `${ORIGIN}/mcp`,
    }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    scope: string;
    expires_in: number;
  };
  expect(body.expires_in).toBe(3600);
  return { ...body, clientId };
};

const connect = async (token: string, mode: "legacy" | { pin: string }) => {
  const client = new Client(
    { name: "spike-test", version: "0.0.0" },
    { versionNegotiation: { mode } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: (input, init) => call(new URL(String(input)).pathname, init),
  });
  await client.connect(transport);
  return client;
};

const rpc = (token: string, method: string, params: object) =>
  call("/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });

it("challenges an unauthenticated call with the resource metadata address", async () => {
  const res = await call("/mcp", { method: "POST", body: "{}" });
  expect(res.status).toBe(401);
  const challenge = res.headers.get("www-authenticate") ?? "";
  expect(challenge).toContain(
    `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );
  expect(challenge).toContain('scope="ledger:read"');
});

it("serves protected resource and authorization server metadata", async () => {
  const resource = await call("/.well-known/oauth-protected-resource/mcp");
  expect(resource.status).toBe(200);
  expect(await resource.json()).toMatchObject({
    resource: `${ORIGIN}/mcp`,
    authorization_servers: [ORIGIN],
    scopes_supported: ["ledger:read"],
  });
  const server = await call("/.well-known/oauth-authorization-server");
  expect(server.status).toBe(200);
  expect(await server.json()).toMatchObject({
    issuer: ORIGIN,
    authorization_endpoint: `${ORIGIN}/oauth/authorize`,
    token_endpoint: `${ORIGIN}/oauth/token`,
    registration_endpoint: `${ORIGIN}/oauth/register`,
    scopes_supported: ["ledger:read", "ledger:write"],
    code_challenge_methods_supported: ["S256"],
  });
});

it("registers a client dynamically", async () => {
  expect(await register()).toMatch(/\S+/);
});

it.each([
  ["2025 stateless", "legacy" as const],
  ["2026-07-28", { pin: "2026-07-28" }],
])("lists and calls ping with a read token over %s", async (_label, mode) => {
  const { access_token, scope } = await tokenFor("ledger:read");
  expect(scope).toBe("ledger:read");
  const client = await connect(access_token, mode);
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(["ping"]);
  expect(tools[0]?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
  const result = await client.callTool({ name: "ping", arguments: {} });
  expect(result.structuredContent).toEqual({ accounts: 2 });
  await client.close();
});

it("negotiates the 2026-07-28 revision when the client asks for it", async () => {
  const { access_token } = await tokenFor("ledger:read");
  const client = await connect(access_token, { pin: "2026-07-28" });
  expect(client.getNegotiatedProtocolVersion()).toBe("2026-07-28");
  await client.close();
});

it("refuses a write tool for a read token with insufficient_scope", async () => {
  const { access_token } = await tokenFor("ledger:read");
  const res = await rpc(access_token, "tools/call", {
    name: "spike_write",
    arguments: { note: "x" },
  });
  expect(res.status).toBe(403);
  const challenge = res.headers.get("www-authenticate") ?? "";
  expect(challenge).toContain('error="insufficient_scope"');
  expect(challenge).toContain('scope="ledger:read ledger:write"');
  expect(challenge).toContain(
    `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );
});

it("refuses the write tool over 2026-07-28 too", async () => {
  const { access_token } = await tokenFor("ledger:read");
  const client = await connect(access_token, { pin: "2026-07-28" });
  await expect(client.callTool({ name: "spike_write", arguments: { note: "x" } })).rejects.toThrow(
    'Insufficient scope: required "ledger:read ledger:write"',
  );
  await client.close();
});

it("lists and runs the write tool for a write token", async () => {
  const { access_token } = await tokenFor("ledger:read ledger:write");
  const client = await connect(access_token, "legacy");
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(["ping", "spike_write"]);
  const result = await client.callTool({ name: "spike_write", arguments: { note: "x" } });
  expect(result.structuredContent).toEqual({ wrote: true });
  await client.close();
});

it("rotates the refresh token on use", async () => {
  const first = await tokenFor("ledger:read");
  const refresh = (token: string) =>
    call(
      "/oauth/token",
      form({ grant_type: "refresh_token", refresh_token: token, client_id: first.clientId }),
    );
  const res = await refresh(first.refresh_token);
  expect(res.status).toBe(200);
  const second = (await res.json()) as { refresh_token: string; access_token: string };
  expect(second.refresh_token).not.toBe(first.refresh_token);
  expect((await rpc(second.access_token, "tools/list", {})).status).toBe(200);
  expect((await refresh(second.refresh_token)).status).toBe(200);
  expect((await refresh(first.refresh_token)).status).toBe(400);
});

it("refuses a token issued by the provider for another origin", async () => {
  const { access_token } = await tokenFor("ledger:read");
  env = { ...env, APP_ORIGIN: "http://127.0.0.1:8787" } as Env;
  const res = await rpc(access_token, "tools/list", {});
  expect(res.status).toBe(401);
});

it("auto-approves only on a loopback host with the spike flag", async () => {
  env = { ...env, MCP_SPIKE_AUTO_APPROVE: undefined } as unknown as Env;
  expect((await call("/oauth/authorize?client_id=x")).status).toBe(503);
  env = { ...env, MCP_SPIKE_AUTO_APPROVE: "true", APP_ORIGIN: "https://example.test" } as Env;
  expect((await call("/oauth/authorize?client_id=x", {}, "https://example.test")).status).toBe(503);
  env = { ...env, APP_ORIGIN: ORIGIN } as Env;
  expect((await call("/oauth/authorize?client_id=unknown")).status).toBe(400);
});

const sameAsApp = async (path: string, init: RequestInit = {}) => {
  const viaWorker = await call(path, init);
  const viaApp = await buildApp(env).request(`${ORIGIN}${path}`, init, env);
  expect(viaWorker.status).toBe(viaApp.status);
  return viaWorker.status;
};

it("leaves the app's own routes as they were", async () => {
  env = { ...env, MCP_SPIKE_AUTO_APPROVE: undefined } as unknown as Env;
  expect(await sameAsApp("/health")).toBe(200);
  expect(await sameAsApp("/api/accounts")).toBe(503);
  env = { ...env, ACCESS_TEAM_DOMAIN: "team.example.test", ACCESS_AUD: "aud" } as Env;
  expect(await sameAsApp("/api/accounts")).toBe(401);
  expect(await sameAsApp("/api/accounts", { headers: { authorization: "Bearer x" } })).toBe(401);
  expect(await sameAsApp("/oauth/authorize")).toBe(401);
  await sameAsApp("/webhooks/plaid", {
    method: "POST",
    headers: { origin: "https://elsewhere.example.test", "content-type": "application/json" },
    body: "{}",
  });
});

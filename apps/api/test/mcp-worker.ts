import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import "./cloudflare-workers.ts";
import type { Env } from "../src/env.ts";
import { makeAccount } from "./builders.ts";
import { testD1 } from "./d1.ts";
import { testKV } from "./kv.ts";
import { TEST_TOOLS } from "./mcp-tools.ts";

const { buildApp } = await import("../src/index.ts");
const { withMcp } = await import("../src/mcp/provider.ts");
const { TOOLS } = await import("../src/mcp/registry.ts");
const { d1Ledger } = await import("../src/db/ledger.ts");

export const ORIGIN = "http://localhost:8787";
export const REDIRECT = "http://localhost:6274/callback";
const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} };

export const testWorker = async (extra: Partial<Env> = {}, devAutoApprove = true) => {
  const fetcher = withMcp(async (r, e, c) => buildApp(e).fetch(r, e, c), [...TOOLS, ...TEST_TOOLS]);
  const env = {
    DB: testD1(),
    OAUTH_KV: testKV(),
    APP_ORIGIN: ORIGIN,
    ...(devAutoApprove && { MCP_DEV_AUTO_APPROVE: "true" }),
    ...extra,
  } as unknown as Env;
  await d1Ledger(env.DB).upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);

  const call = (path: string, init: RequestInit = {}, origin = ORIGIN) => {
    const request = new Request(`${origin}${path}`, init);
    request.headers.set("host", new URL(origin).host);
    return fetcher(request, env, ctx as unknown as ExecutionContext);
  };

  const form = (body: Record<string, string>) => ({
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });

  const register = async (name = "Test client") => {
    const res = await call("/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: name,
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: "none",
      }),
    });
    if (res.status !== 201) throw new Error(`register ${res.status}`);
    return ((await res.json()) as { client_id: string }).client_id;
  };

  const authorizeQuery = (clientId: string, scope: string, verifier: string) =>
    new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope,
      state: "s1",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource: `${ORIGIN}/mcp`,
    });

  const exchange = async (clientId: string, location: string, verifier: string) => {
    const code = new URL(location).searchParams.get("code") ?? "";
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
    if (res.status !== 200) throw new Error(`token ${res.status}`);
    return (await res.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
      expires_in: number;
    };
  };

  const tokenFor = async (scope: string) => {
    const clientId = await register();
    const verifier = randomBytes(32).toString("base64url");
    const authorized = await call(`/oauth/authorize?${authorizeQuery(clientId, scope, verifier)}`);
    if (authorized.status !== 302) throw new Error(`authorize ${authorized.status}`);
    const token = await exchange(clientId, authorized.headers.get("location") ?? "", verifier);
    return { ...token, clientId };
  };

  const connect = async (token: string, mode: "legacy" | { pin: string } = "legacy") => {
    const client = new Client({ name: "test", version: "0.0.0" }, { versionNegotiation: { mode } });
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

  return { env, call, register, authorizeQuery, exchange, tokenFor, connect, rpc };
};

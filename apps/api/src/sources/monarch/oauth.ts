import type { Env } from "../../env.ts";
import { rec, str, tryParse } from "./json.ts";
import type { FetchFn, McpAuth } from "./mcp.ts";

const PROVIDER = "monarch";
const SKEW_MS = 30_000;

export interface OAuthClient {
  clientId: string;
  clientSecret?: string | undefined;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  resource: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
}

interface Row {
  client_json: string;
  tokens_json: string | null;
  pkce_verifier: string | null;
  state: string | null;
}

export const redirectUri = (env: Env) => `${env.APP_ORIGIN}/auth/monarch/callback`;

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

export const randomToken = (size = 32) => base64Url(crypto.getRandomValues(new Uint8Array(size)));

export const challengeFor = async (verifier: string) =>
  base64Url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );

export const tokenStore = (db: D1Database) => ({
  async row(): Promise<Row | null> {
    return db
      .prepare(
        "SELECT client_json, tokens_json, pkce_verifier, state FROM oauth_tokens WHERE provider = ?",
      )
      .bind(PROVIDER)
      .first<Row>();
  },
  async client(): Promise<OAuthClient | null> {
    const row = await this.row();
    return row ? (tryParse(row.client_json) as OAuthClient) : null;
  },
  async tokens(): Promise<Tokens | null> {
    const row = await this.row();
    return row?.tokens_json ? (tryParse(row.tokens_json) as Tokens) : null;
  },
  async savePending(client: OAuthClient, verifier: string, state: string, now: string) {
    await db
      .prepare(
        `INSERT INTO oauth_tokens (provider, client_json, pkce_verifier, state, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET client_json = excluded.client_json,
           pkce_verifier = excluded.pkce_verifier, state = excluded.state,
           updated_at = excluded.updated_at`,
      )
      .bind(PROVIDER, JSON.stringify(client), verifier, state, now)
      .run();
  },
  async saveTokens(tokens: Tokens, now: string, clearPending = false) {
    await db
      .prepare(
        `UPDATE oauth_tokens SET tokens_json = ?, updated_at = ?${
          clearPending ? ", pkce_verifier = NULL, state = NULL" : ""
        } WHERE provider = ?`,
      )
      .bind(JSON.stringify(tokens), now, PROVIDER)
      .run();
  },
});

const getJson = async (fetchFn: FetchFn, url: string): Promise<Record<string, unknown> | null> => {
  const res = await fetchFn(url, { headers: { accept: "application/json" } }).catch(() => null);
  return res?.ok ? rec(await res.json().catch(() => null)) : null;
};

const resourceMetadata = async (fetchFn: FetchFn, mcpUrl: string) => {
  const { origin, pathname } = new URL(mcpUrl);
  const path = pathname === "/" ? "" : pathname;
  const direct =
    (await getJson(fetchFn, `${origin}/.well-known/oauth-protected-resource${path}`)) ??
    (await getJson(fetchFn, `${origin}/.well-known/oauth-protected-resource`));
  if (direct) return direct;
  const probe = await fetchFn(mcpUrl, { method: "POST" }).catch(() => null);
  const header = probe?.headers.get("www-authenticate") ?? "";
  const hint = /resource_metadata="([^"]+)"/.exec(header)?.[1];
  const hinted = hint ? await getJson(fetchFn, hint) : null;
  if (!hinted) throw new Error("Monarch OAuth discovery failed");
  return hinted;
};

export const discover = async (fetchFn: FetchFn, mcpUrl: string) => {
  const resource = await resourceMetadata(fetchFn, mcpUrl);
  const issuer = str(
    Array.isArray(resource.authorization_servers) && resource.authorization_servers[0],
  );
  if (!issuer) throw new Error("Monarch OAuth discovery found no authorization server");
  const { origin, pathname } = new URL(issuer);
  const path = pathname === "/" ? "" : pathname;
  const meta =
    (await getJson(fetchFn, `${origin}/.well-known/oauth-authorization-server${path}`)) ??
    (await getJson(fetchFn, `${origin}/.well-known/openid-configuration${path}`));
  if (!meta?.authorization_endpoint || !meta.token_endpoint)
    throw new Error("Monarch authorization server metadata is incomplete");
  return {
    authorizationEndpoint: str(meta.authorization_endpoint),
    tokenEndpoint: str(meta.token_endpoint),
    registrationEndpoint: str(meta.registration_endpoint),
    resource: str(resource.resource) || mcpUrl,
  };
};

const register = async (fetchFn: FetchFn, endpoint: string, redirect: string) => {
  if (!endpoint) throw new Error("Monarch does not offer dynamic client registration");
  const res = await fetchFn(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Finances",
      redirect_uris: [redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!res.ok) throw new Error(`Monarch client registration failed with ${res.status}`);
  const body = rec(await res.json());
  if (!body.client_id) throw new Error("Monarch client registration returned no client_id");
  return { clientId: str(body.client_id), clientSecret: str(body.client_secret) || undefined };
};

export const startAuth = async (
  env: Env,
  db: D1Database,
  fetchFn: FetchFn,
  now: () => Date = () => new Date(),
): Promise<string> => {
  const store = tokenStore(db);
  const redirect = redirectUri(env);
  const found = await discover(fetchFn, env.MONARCH_MCP_URL);
  const existing = await store.client();
  const registered =
    existing && existing.redirectUri === redirect
      ? { clientId: existing.clientId, clientSecret: existing.clientSecret }
      : await register(fetchFn, found.registrationEndpoint, redirect);
  const client: OAuthClient = {
    ...registered,
    redirectUri: redirect,
    authorizationEndpoint: found.authorizationEndpoint,
    tokenEndpoint: found.tokenEndpoint,
    resource: found.resource,
  };
  const verifier = randomToken(48);
  const state = randomToken(16);
  await store.savePending(client, verifier, state, now().toISOString());
  const url = new URL(client.authorizationEndpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: redirect,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256",
    state,
    resource: client.resource,
  }).toString();
  return url.toString();
};

const tokenRequest = async (
  fetchFn: FetchFn,
  client: OAuthClient,
  params: Record<string, string>,
  previousRefresh: string | null,
  now: Date,
): Promise<Tokens> => {
  const body = new URLSearchParams({ ...params, client_id: client.clientId });
  if (client.clientSecret) body.set("client_secret", client.clientSecret);
  const res = await fetchFn(client.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
  });
  const json = rec(await res.json().catch(() => null));
  if (!res.ok || !json.access_token)
    throw new Error(
      `Monarch token request failed with ${res.status}; reconnect at /auth/monarch/start`,
    );
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : null;
  return {
    accessToken: str(json.access_token),
    refreshToken: str(json.refresh_token) || previousRefresh,
    expiresAt: expiresIn === null ? null : now.getTime() + expiresIn * 1000,
  };
};

export const finishAuth = async (
  db: D1Database,
  fetchFn: FetchFn,
  code: string,
  state: string,
  now: () => Date = () => new Date(),
): Promise<void> => {
  const store = tokenStore(db);
  const row = await store.row();
  if (!row?.state || !row.pkce_verifier || row.state !== state)
    throw new Error("Monarch authorization state mismatch");
  const client = tryParse(row.client_json) as OAuthClient;
  const tokens = await tokenRequest(
    fetchFn,
    client,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: client.redirectUri,
      code_verifier: row.pkce_verifier,
      resource: client.resource,
    },
    null,
    now(),
  );
  await store.saveTokens(tokens, now().toISOString(), true);
};

export const monarchAuth = (
  db: D1Database,
  fetchFn: FetchFn,
  now: () => Date = () => new Date(),
): McpAuth => {
  const store = tokenStore(db);
  const refresh = async () => {
    const client = await store.client();
    const current = await store.tokens();
    if (!client || !current?.refreshToken)
      throw new Error("Monarch is not connected; visit /auth/monarch/start");
    const tokens = await tokenRequest(
      fetchFn,
      client,
      {
        grant_type: "refresh_token",
        refresh_token: current.refreshToken,
        resource: client.resource,
      },
      current.refreshToken,
      now(),
    );
    await store.saveTokens(tokens, now().toISOString());
    return tokens.accessToken;
  };
  return {
    async token() {
      const current = await store.tokens();
      if (!current) throw new Error("Monarch is not connected; visit /auth/monarch/start");
      const expired = current.expiresAt !== null && current.expiresAt - SKEW_MS <= now().getTime();
      return expired ? refresh() : current.accessToken;
    },
    refresh,
  };
};

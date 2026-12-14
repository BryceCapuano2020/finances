import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import { AUTH_REQUEST_TTL_MS, connectionsStore } from "./auth/connections-store.ts";
import { approve } from "./auth/grants.ts";
import { WRITE } from "./scopes.ts";

export const AUTHORIZE_PATH = "/oauth/authorize";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

interface AuthorizeEnv {
  DB: D1Database;
  OAUTH_PROVIDER: OAuthHelpers;
  MCP_DEV_AUTO_APPROVE?: string;
}

const pending = async (env: AuthorizeEnv, request: Request) => {
  const auth = await env.OAUTH_PROVIDER.parseAuthRequest(request).catch(() => null);
  const client = auth ? await env.OAUTH_PROVIDER.lookupClient(auth.clientId) : null;
  if (!auth || !client?.redirectUris.includes(auth.redirectUri)) return null;
  return { auth, clientName: client.clientName ?? client.clientId };
};

const invalid = () => Response.json({ error: "invalid authorization request" }, { status: 400 });

export const isDevAutoApprove = (request: Request, env: AuthorizeEnv) => {
  const url = new URL(request.url);
  return (
    url.pathname === AUTHORIZE_PATH &&
    env.MCP_DEV_AUTO_APPROVE === "true" &&
    LOOPBACK.has(url.hostname)
  );
};

export const devAutoApprove = async (request: Request, env: AuthorizeEnv) => {
  const found = await pending(env, request);
  if (!found) return invalid();
  const { redirectTo } = await approve(env, {
    request: found.auth,
    clientName: found.clientName,
    userId: "local-dev",
    write: found.auth.scope.includes(WRITE),
    now: new Date(),
  });
  return Response.redirect(redirectTo, 302);
};

export const authorizeRoutes = () =>
  new Hono<{ Bindings: AuthorizeEnv }>().get("/authorize", async (c) => {
    const found = await pending(c.env, c.req.raw);
    if (!found) return invalid();
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + AUTH_REQUEST_TTL_MS).toISOString();
    await connectionsStore(c.env.DB).saveRequest(
      { id, request: found.auth, clientName: found.clientName },
      expiresAt,
    );
    return c.redirect(`/connect/${id}`, 302);
  });

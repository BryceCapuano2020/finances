import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { READ, SCOPES } from "./scopes.ts";

export const AUTHORIZE_PATH = "/oauth/authorize";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

interface AutoApproveEnv {
  MCP_SPIKE_AUTO_APPROVE?: string;
  OAUTH_PROVIDER: OAuthHelpers;
}

export const isAutoApprove = (request: Request, env: AutoApproveEnv) => {
  const url = new URL(request.url);
  return (
    url.pathname === AUTHORIZE_PATH &&
    env.MCP_SPIKE_AUTO_APPROVE === "true" &&
    LOOPBACK.has(url.hostname)
  );
};

export const autoApprove = async (request: Request, env: AutoApproveEnv) => {
  const auth = await env.OAUTH_PROVIDER.parseAuthRequest(request).catch(() => null);
  if (!auth) return new Response("invalid authorization request", { status: 400 });
  const granted = auth.scope.filter((s) => SCOPES.includes(s));
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: auth,
    userId: "local-dev",
    metadata: {},
    scope: granted.length ? granted : [READ],
    props: { household: "self" },
  });
  return Response.redirect(redirectTo, 302);
};

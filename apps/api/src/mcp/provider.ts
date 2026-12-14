import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env.ts";
import { AUTHORIZE_PATH, autoApprove, isAutoApprove } from "./authorize.ts";
import { mcpApiHandler } from "./handler.ts";
import { READ, SCOPES } from "./scopes.ts";

const MCP_PATH = "/mcp";

type AppFetch = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

const providers = new Map<string, OAuthProvider<Env>>();

const build = (origin: string, app: AppFetch) =>
  new OAuthProvider<Env>({
    apiRoute: MCP_PATH,
    apiHandler: mcpApiHandler,
    defaultHandler: {
      fetch: (request, env, ctx) =>
        isAutoApprove(request, env) ? autoApprove(request, env) : app(request, env, ctx),
    },
    authorizeEndpoint: AUTHORIZE_PATH,
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: SCOPES,
    requiredScopes: [READ],
    resourceMetadata: { resource: `${origin}${MCP_PATH}`, resource_name: "Finances" },
    accessTokenTTL: 3600,
    refreshTokenTTL: 30 * 86400,
    refreshTokenIdleTTL: 30 * 86400,
    clientIdMetadataDocumentEnabled: true,
  });

export const withMcp =
  (app: AppFetch): AppFetch =>
  (request, env, ctx) => {
    const origin = env.APP_ORIGIN;
    const provider = providers.get(origin) ?? build(origin, app);
    providers.set(origin, provider);
    return provider.fetch(request, env, ctx);
  };

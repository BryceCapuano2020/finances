import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env.ts";
import { envFor, userFor } from "../store/asker.ts";
import { meteredHandler } from "../telemetry/metered-handler.ts";
import { AUTHORIZE_PATH, devAutoApprove, isDevAutoApprove } from "./authorize.ts";
import type { ToolDef } from "./contract.ts";
import { mcpApiHandler, type PlaidFactory } from "./handler.ts";
import { TOOLS } from "./registry.ts";
import { READ, SCOPES } from "./scopes.ts";

const MCP_PATH = "/mcp";
const DAY_SECONDS = 86_400;

type AppFetch = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

const build = (origin: string, app: AppFetch, tools: readonly ToolDef[], plaid?: PlaidFactory) =>
  new OAuthProvider<Env>({
    apiRoute: MCP_PATH,
    apiHandler: { fetch: meteredHandler(MCP_PATH, mcpApiHandler(tools, plaid).fetch) },
    defaultHandler: {
      fetch: (request, env, ctx) =>
        isDevAutoApprove(request, env)
          ? devAutoApprove(request, envFor(env, userFor({ by: "assistant" })))
          : app(request, env, ctx),
    },
    authorizeEndpoint: AUTHORIZE_PATH,
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: SCOPES,
    requiredScopes: [READ],
    resourceMetadata: { resource: `${origin}${MCP_PATH}`, resource_name: "Ingot" },
    accessTokenTTL: 3600,
    refreshTokenTTL: 30 * DAY_SECONDS,
    refreshTokenIdleTTL: 30 * DAY_SECONDS,
    clientIdMetadataDocumentEnabled: true,
  });

export const withMcp = (
  app: AppFetch,
  tools: readonly ToolDef[] = TOOLS,
  plaid?: PlaidFactory,
): AppFetch => {
  const providers = new Map<string, OAuthProvider<Env>>();
  return (request, env, ctx) => {
    const origin = env.APP_ORIGIN;
    const provider = providers.get(origin) ?? build(origin, app, tools, plaid);
    providers.set(origin, provider);
    return provider.fetch(request, env, ctx);
  };
};

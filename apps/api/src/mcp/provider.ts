import {
  GrantType,
  getOAuthApi,
  OAuthProvider,
  type OAuthProviderOptions,
} from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env.ts";
import { meteredHandler } from "../telemetry/metered-handler.ts";
import { endEarlier } from "./auth/grants.ts";
import { AUTHORIZE_PATH, devAutoApprove, isDevAutoApprove } from "./authorize.ts";
import type { ToolDef } from "./contract.ts";
import { mcpApiHandler, type PlaidFactory } from "./handler.ts";
import { TOOLS } from "./registry.ts";
import { READ, SCOPES } from "./scopes.ts";

const MCP_PATH = "/mcp";
const DAY_SECONDS = 86_400;

type AppFetch = (request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

const build = (origin: string, app: AppFetch, tools: readonly ToolDef[], plaid?: PlaidFactory) => {
  const options: OAuthProviderOptions<Env> = {
    apiRoute: MCP_PATH,
    apiHandler: { fetch: meteredHandler(MCP_PATH, mcpApiHandler(tools, plaid).fetch) },
    defaultHandler: {
      fetch: (request, env, ctx) =>
        isDevAutoApprove(request, env) ? devAutoApprove(request, env) : app(request, env, ctx),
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
    tokenExchangeCallback: async ({ grantType, props, env }) => {
      if (grantType !== GrantType.AUTHORIZATION_CODE || !props.endEarlier) return;
      const grants = { DB: env.DB, OAUTH_PROVIDER: getOAuthApi(options, env) };
      await endEarlier(grants, props.connectionId, props.endEarlier, new Date());
    },
  };
  return new OAuthProvider<Env>(options);
};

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

import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export interface Env {
  DB: D1Database;
  APP_ORIGIN: string;
  APP_TIME_ZONE?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  MONARCH_ENABLED?: string;
  MONARCH_MCP_URL: string;
  PLAID_CLIENT_ID?: string;
  PLAID_SECRET?: string;
  PLAID_ENV?: "sandbox" | "production";
  PLAID_TOKEN_KEY?: string;
  TIINGO_API_KEY?: string;
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  MCP_DEV_AUTO_APPROVE?: string;
}

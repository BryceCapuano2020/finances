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
  SNAPTRADE_CLIENT_ID: string;
  SNAPTRADE_CONSUMER_KEY: string;
}

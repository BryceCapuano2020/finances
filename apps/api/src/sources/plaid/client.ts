import { d1Ledger } from "../../db/ledger.ts";
import type { SyncStore } from "../../db/ledger-sync-state.ts";
import type { Env } from "../../env.ts";
import { type TokenVault, tokenVault } from "./vault.ts";

export interface PlaidDeps {
  fetch?: typeof fetch;
  now?: () => Date;
  ledger?: (db: D1Database) => SyncStore;
}

export const ledgerFor = (deps: PlaidDeps, db: D1Database): SyncStore =>
  (deps.ledger ?? d1Ledger)(db);

export type PlaidApi = <T>(path: string, body: Record<string, unknown>) => Promise<T>;

export interface PlaidConfig {
  api: PlaidApi;
  vault: TokenVault;
}

export class PlaidError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The call never got an answer: network down, DNS or a timeout. */
export const UNREACHABLE = "PLAID_UNREACHABLE";

const BASE_URL = {
  sandbox: "https://sandbox.plaid.com",
  production: "https://production.plaid.com",
};

const plaidApi =
  (clientId: string, secret: string, plaidEnv: "sandbox" | "production", fetchFn: typeof fetch) =>
  async <T>(path: string, body: Record<string, unknown>): Promise<T> => {
    const res = await fetchFn(`${BASE_URL[plaidEnv]}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "plaid-client-id": clientId,
        "plaid-secret": secret,
      },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new PlaidError(UNREACHABLE, "Plaid could not be reached", 502);
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok)
      throw new PlaidError(
        String(json.error_code ?? `HTTP_${res.status}`),
        String(json.error_message ?? `Plaid request failed with ${res.status}`),
        res.status,
      );
    return json as T;
  };

export const plaidConfig = async (env: Env, deps: PlaidDeps): Promise<PlaidConfig | null> => {
  if (!env.PLAID_CLIENT_ID || !env.PLAID_SECRET || !env.PLAID_ENV || !env.PLAID_TOKEN_KEY)
    return null;
  return {
    api: plaidApi(env.PLAID_CLIENT_ID, env.PLAID_SECRET, env.PLAID_ENV, deps.fetch ?? fetch),
    vault: await tokenVault(env.PLAID_TOKEN_KEY),
  };
};

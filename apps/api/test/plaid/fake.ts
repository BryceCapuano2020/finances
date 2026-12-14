import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import type { Env } from "../../src/env.ts";
import { type NewItem, plaidItems } from "../../src/sources/plaid/items.ts";
import { tokenVault } from "../../src/sources/plaid/vault.ts";
import {
  accountsResponse,
  holdingsResponse,
  investmentTransactionsResponse,
  transactionPages,
} from "./fixtures.ts";

export const TOKEN_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

interface Seen {
  path: string;
  headers: Headers;
  body: Record<string, unknown>;
}

type Handler = unknown | ((body: Record<string, unknown>) => unknown);

export const plaidError = (code: string, status = 400) => ({
  __status: status,
  error_code: code,
  error_message: `${code} happened`,
});

export const fakePlaid = (overrides: Record<string, Handler> = {}) => {
  const seen: Seen[] = [];
  const handlers: Record<string, Handler> = {
    "/link/token/create": { link_token: "link-sandbox-1" },
    "/item/public_token/exchange": { access_token: "access-secret-1", item_id: "item-1" },
    "/item/remove": {},
    "/sandbox/public_token/create": { public_token: "public-sandbox-1" },
    "/accounts/get": accountsResponse,
    "/transactions/sync": (body: Record<string, unknown>) =>
      body.cursor === "cursor-1" ? transactionPages[1] : transactionPages[0],
    "/item/get": {
      item: {
        item_id: "item-1",
        institution_id: "ins_test",
        products: ["transactions", "investments"],
      },
    },
    "/institutions/get_by_id": { institution: {} },
    "/institutions/search": { institutions: [] },
    "/investments/holdings/get": holdingsResponse,
    "/investments/transactions/get": investmentTransactionsResponse,
    ...overrides,
  };
  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    seen.push({ path: url.pathname, headers: new Headers(init?.headers), body });
    const handler = handlers[url.pathname];
    if (handler === undefined) return new Response("{}", { status: 404 });
    const value = (typeof handler === "function" ? handler(body) : handler) as Record<
      string,
      unknown
    >;
    const status = typeof value.__status === "number" ? value.__status : 200;
    return new Response(JSON.stringify(value), { status });
  };
  return { fetchFn, seen };
};

export const plaidEnv = (db: D1Database, extra: Partial<Env> = {}): Env =>
  ({
    DB: db,
    APP_ORIGIN: "https://api.example.test",
    PLAID_CLIENT_ID: "client-id",
    PLAID_SECRET: "secret",
    PLAID_ENV: "sandbox",
    PLAID_TOKEN_KEY: TOKEN_KEY,
    ...extra,
  }) as Env;

export const executionCtx = () => {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil: (p: Promise<unknown>) => void pending.push(p),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
    done: async () => void (await Promise.all(pending)),
  };
};

export const plaidLedger = (db: D1Database) => {
  const log: string[] = [];
  const base = d1Ledger(db);
  const ledger: OverridableLedger = {
    ...base,
    upsertTransactions: async (rows) => {
      log.push(`upsert ${rows.map((r) => r.id).join(",")}`);
      await base.upsertTransactions(rows);
    },
    carryOverrides: async (moves) => {
      log.push(`carry ${moves.map((m) => `${m.from}>${m.to}`).join(",")}`);
      await base.carryOverrides(moves);
    },
    removeTransactions: async (ids) => {
      log.push(`remove ${ids.join(",")}`);
      await base.removeTransactions(ids);
    },
    closeAccounts: async (ids, on) => {
      log.push(`closeAccounts ${ids.join(",")}`);
      await base.closeAccounts(ids, on);
    },
  };
  return { ledger, log };
};

export const seedItem = async (
  db: D1Database,
  over: Partial<NewItem> = {},
  at = "2030-11-01T00:00:00Z",
) => {
  const items = plaidItems(db, await tokenVault(TOKEN_KEY));
  await items.add(
    {
      itemId: "item-1",
      institutionName: "Test Bank",
      institutionId: "ins_test",
      accessToken: "access-secret-1",
      status: "live",
      ...over,
    },
    at,
  );
  return items;
};

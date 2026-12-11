import type { Holding, LedgerWriter } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { Env } from "../../env.ts";
import { snaptradeAuthRoutes, snaptradeSource } from "./index.ts";
import { sign } from "./sign.ts";

const makeEnv = (): Env => ({
  DB: testD1(),
  APP_ORIGIN: "https://app.test",
  BASELINE_TOKEN: "t",
  MONARCH_MCP_URL: "https://m.test",
  SNAPTRADE_CLIENT_ID: "CID",
  SNAPTRADE_CONSUMER_KEY: "KEY",
});

interface Call {
  method: string;
  url: URL;
  body: unknown;
  signature: string | null;
}

const fakeFetch = (routes: Record<string, unknown>) => {
  const calls: Call[] = [];
  const fn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = new Headers(init?.headers);
    calls.push({ method: init?.method ?? "GET", url, body, signature: headers.get("Signature") });
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    if (!(key in routes)) return new Response("nope", { status: 404 });
    return Response.json(routes[key]);
  };
  return { fn: fn as typeof fetch, calls };
};

const storedUser = (env: Env) =>
  env.DB.prepare("SELECT client_json FROM oauth_tokens WHERE provider = 'snaptrade'").first<{
    client_json: string;
  }>();

describe("auth routes", () => {
  it("registers once, persists the secret and redirects to the portal", async () => {
    const env = makeEnv();
    const { fn, calls } = fakeFetch({
      "POST /snapTrade/registerUser": { userId: "owner", userSecret: "sec" },
      "POST /snapTrade/login": { redirectURI: "https://portal.test/go" },
    });
    const app = snaptradeAuthRoutes(fn);
    const res = await app.request("https://api.test/start", {}, env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://portal.test/go");
    expect(JSON.parse((await storedUser(env))?.client_json ?? "")).toEqual({
      userId: "owner",
      userSecret: "sec",
    });
    const login = calls[1];
    expect(login?.url.searchParams.get("userSecret")).toBe("sec");
    expect(login?.body).toEqual({ customRedirect: "https://api.test/callback" });
    await app.request("https://api.test/start", {}, env);
    expect(calls.filter((c) => c.url.pathname === "/snapTrade/registerUser")).toHaveLength(1);
  });

  it("signs requests with the consumer key", async () => {
    const env = makeEnv();
    const { fn, calls } = fakeFetch({
      "POST /snapTrade/registerUser": { userId: "owner", userSecret: "sec" },
      "POST /snapTrade/login": { redirectURI: "https://portal.test/go" },
    });
    await snaptradeAuthRoutes(fn).request("https://api.test/start", {}, env);
    const c = calls[0];
    expect(c?.url.searchParams.get("clientId")).toBe("CID");
    const expected = await sign("KEY", "/snapTrade/registerUser", c?.url.search.slice(1) ?? "", {
      userId: "owner",
    });
    expect(c?.signature).toBe(expected);
  });

  it("shows a success page on callback", async () => {
    const res = await snaptradeAuthRoutes().request("/callback", {}, makeEnv());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("SnapTrade connected");
  });
});

const writer = () => {
  const accounts: unknown[] = [];
  const holdings: Record<string, Holding[]> = {};
  const w = {
    upsertAccounts: async (a: unknown[]) => {
      accounts.push(...a);
    },
    replaceHoldings: async (id: string, h: Holding[]) => {
      holdings[id] = h;
    },
  } as unknown as LedgerWriter;
  return { w, accounts, holdings };
};

describe("sync", () => {
  it("fails clearly when no user is registered", async () => {
    const { fn } = fakeFetch({});
    const { w } = writer();
    const r = await snaptradeSource(makeEnv(), fn).sync(w, "2026-01-01");
    expect(r.ok).toBe(false);
    expect(r.error).toContain("/auth/snaptrade/start");
  });

  it("upserts accounts and replaces holdings", async () => {
    const env = makeEnv();
    await env.DB.prepare(
      "INSERT INTO oauth_tokens (provider, client_json, updated_at) VALUES ('snaptrade', ?, 'x')",
    )
      .bind(JSON.stringify({ userId: "owner", userSecret: "sec" }))
      .run();
    const { fn, calls } = fakeFetch({
      "GET /accounts/all": {
        results: [
          {
            kind: "investment",
            id: "a1",
            display_name: "One",
            raw_type: "IRA",
            net_value: { amount: 10.5, currency: "USD" },
          },
          { kind: "deposit", id: "d1", display_name: "Bank", raw_type: null, net_value: null },
        ],
      },
      "GET /accounts/a1/positions/all": {
        results: [
          {
            instrument: { kind: "stock", symbol: "AAA" },
            units: "2",
            price: "5.25",
            cost_basis: "4",
          },
        ],
      },
    });
    const { w, accounts, holdings } = writer();
    const r = await snaptradeSource(env, fn).sync(w, "2026-01-01");
    expect(r).toEqual({ source: "snaptrade", ok: true, counts: { accounts: 1, holdings: 1 } });
    expect(accounts).toHaveLength(1);
    expect(holdings["snaptrade:a1"]).toEqual([
      {
        accountId: "snaptrade:a1",
        symbol: "AAA",
        quantity: 2,
        valueCents: 1050,
        costBasisCents: 800,
      },
    ]);
    expect(calls[0]?.url.searchParams.get("userId")).toBe("owner");
  });

  it("reports api errors", async () => {
    const env = makeEnv();
    await env.DB.prepare(
      "INSERT INTO oauth_tokens (provider, client_json, updated_at) VALUES ('snaptrade', ?, 'x')",
    )
      .bind(JSON.stringify({ userId: "owner", userSecret: "sec" }))
      .run();
    const { fn } = fakeFetch({});
    const r = await snaptradeSource(env, fn).sync(writer().w, "2026-01-01");
    expect(r.ok).toBe(false);
    expect(r.error).toContain("404");
  });
});

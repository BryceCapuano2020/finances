import type { LedgerWriter } from "@finances/core";
import { expect, it, vi } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { fakeMonarch, MCP_URL } from "../../../test/monarch/fake.ts";
import { transactionsResult } from "../../../test/monarch/fixtures.ts";
import { tokenStore } from "../../../test/monarch/token-store.ts";
import type { Env } from "../../env.ts";
import { monarchAuthRoutes, monarchSource } from "./index.ts";
import { syncMonarch } from "./sync.ts";

const recorder = () => {
  const calls: [string, unknown[]][] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]) =>
      void calls.push([name, args]);
  const writer = {
    upsertAccounts: record("accounts"),
    upsertCategories: record("categories"),
    upsertTransactions: record("transactions"),
    replaceBudget: record("budget"),
    replaceRecurring: record("recurring"),
    replaceRules: record("rules"),
    replaceHoldings: record("holdings"),
    replaceNetWorth: record("netWorth"),
  } as LedgerWriter;
  return { writer, calls };
};

const setup = async (options = {}) => {
  const db = testD1();
  const env = { DB: db, APP_ORIGIN: "https://api.example.test", MONARCH_MCP_URL: MCP_URL } as Env;
  const fake = fakeMonarch(options);
  const routes = monarchAuthRoutes({
    fetch: fake.fetchFn,
    now: () => new Date("2030-11-10T12:00:00Z"),
  });
  return { db, env, fake, routes };
};

it("runs the full connect flow through the routes", async () => {
  const { db, env, routes } = await setup();
  const start = await routes.request("/start", {}, env);
  expect(start.status).toBe(302);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
  const ok = await routes.request(`/callback?code=abc&state=${state}`, {}, env);
  expect(ok.status).toBe(200);
  expect(await ok.text()).toContain("Monarch connected");
  expect((await tokenStore(db).tokens())?.accessToken).toBe("access-2");
});

it("rejects a bad callback", async () => {
  const { env, routes } = await setup();
  await routes.request("/start", {}, env);
  expect((await routes.request("/callback?code=abc&state=bad", {}, env)).status).toBe(400);
  expect((await routes.request("/callback", {}, env)).status).toBe(400);
});

it("answers a never-issued state with 400 and a short fixed message", async () => {
  const { env, routes } = await setup();
  const res = await routes.request("/callback?code=abc&state=never-issued", {}, env);
  expect(res.status).toBe(400);
  const body = await res.text();
  expect(body.length).toBeLessThan(100);
  expect(body).not.toMatch(/error|mismatch/i);
});

it("answers a failed call to Monarch with 502 and no raw error text", async () => {
  const { env, routes } = await setup();
  const start = await routes.request("/start", {}, env);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
  const failing = monarchAuthRoutes({
    fetch: async () => new Response("upstream-detail", { status: 500 }),
  });
  const res = await failing.request(`/callback?code=abc&state=${state}`, {}, env);
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain("upstream-detail");
  expect((await routes.request(`/callback?code=abc&state=${state}`, {}, env)).status).toBe(200);
});

it("syncs every entity in FK order and reports counts", async () => {
  const { db, env, fake } = await setup();
  await tokenStore(db).savePending(
    {
      clientId: "c",
      redirectUri: "r",
      authorizationEndpoint: "a",
      tokenEndpoint: "t",
      resource: MCP_URL,
    },
    "v",
    "s",
    "now",
  );
  await tokenStore(db).saveTokens(
    { accessToken: "access-1", refreshToken: "r", expiresAt: null },
    "now",
  );
  const { writer, calls } = recorder();
  const source = monarchSource(env, {
    fetch: fake.fetchFn,
    now: () => new Date("2030-11-10T12:00:00Z"),
  });
  const result = await source.sync(writer, "2030-10-01");
  expect(result).toEqual({
    source: "monarch",
    ok: true,
    counts: {
      categories: 3,
      accounts: 7,
      netWorth: 2,
      transactions: 3,
      budget: 2,
      recurring: 1,
      rules: 2,
    },
  });
  expect(calls.map(([n]) => n)).toEqual([
    "categories",
    "accounts",
    "netWorth",
    "transactions",
    "budget",
    "budget",
    "budget",
    "recurring",
    "rules",
  ]);
  expect(calls.filter(([n]) => n === "budget").map(([, a]) => a[0])).toEqual([
    "2030-10",
    "2030-11",
    "2030-12",
  ]);
  expect(fake.toolCalls.map((c) => c.name)).not.toContain("GetGoals");
  const tx = fake.toolCalls.find((c) => c.name === "GetTransactions");
  expect(tx?.args).toMatchObject({
    start_date: "2030-10-01",
    end_date: "2030-11-10",
    limit: 100,
    include_details: false,
    intent: "organizing_finances",
  });
  expect(fake.toolCalls.find((c) => c.name === "GetNetWorthHistory")?.args).toEqual({
    intent: "net_worth_tracking",
    start_date: "2029-10-06",
    end_date: "2030-11-10",
    interval: "week",
  });
  expect(calls.find(([n]) => n === "netWorth")?.[1][0]).toBe("monarch");
  expect(fake.toolCalls.every((c) => typeof c.args.intent === "string")).toBe(true);
  expect(fake.toolCalls.find((c) => c.name === "GetBudget")?.args).toMatchObject({
    start_date: "2030-10-01",
    end_date: "2030-12-31",
    include_actuals: false,
  });
});

it("pages transactions until next_offset ends", async () => {
  const first = { transactions: transactionsResult.transactions.slice(0, 1), next_offset: 100 };
  const second = { transactions: transactionsResult.transactions.slice(1, 2), next_offset: null };
  const { db, env, fake } = await setup({ pages: [first, second] });
  await tokenStore(db).savePending(
    {
      clientId: "c",
      redirectUri: "r",
      authorizationEndpoint: "a",
      tokenEndpoint: "t",
      resource: MCP_URL,
    },
    "v",
    "s",
    "now",
  );
  await tokenStore(db).saveTokens(
    { accessToken: "access-1", refreshToken: null, expiresAt: null },
    "now",
  );
  const { writer, calls } = recorder();
  await monarchSource(env, { fetch: fake.fetchFn }).sync(writer, "2030-10-01");
  expect(calls.filter(([n]) => n === "transactions")).toHaveLength(2);
  expect(
    fake.toolCalls.filter((c) => c.name === "GetTransactions").map((c) => c.args.offset),
  ).toEqual([0, 100]);
});

it("computes the budget window", async () => {
  const asked: Record<string, unknown>[] = [];
  const { writer, calls } = recorder();
  const call = async (tool: string, args: Record<string, unknown>) => {
    if (tool === "GetBudget") asked.push(args);
    return {};
  };
  await syncMonarch(call, writer, "2030-01-01", "2030-01-15", "2030-01-15T00:00:00Z");
  expect(asked).toMatchObject([{ start_date: "2029-12-01", end_date: "2030-02-28" }]);
  const months = calls.filter(([n]) => n === "budget").map(([, args]) => args[0]);
  expect(months).toEqual(["2029-12", "2030-01", "2030-02"]);
});

it("shows registration failures as a 502 page with the message", async () => {
  const { env, routes } = await setup({ registerStatus: 400 });
  const res = await routes.request("/start", {}, env);
  expect(res.status).toBe(502);
  expect(await res.text()).toContain("invalid_client_metadata");
});

it("escapes error text", async () => {
  const { env } = await setup();
  const res = await monarchAuthRoutes({
    fetch: async () => new Response("<script>", { status: 500 }),
  }).request("/start", {}, env);
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain("<script>");
});

it("keeps a successful token reply out of the error message", async () => {
  const { env, routes } = await setup();
  const start = await routes.request("/start", {}, env);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const odd = monarchAuthRoutes({ fetch: async () => Response.json({ accessToken: "secret-at" }) });
  const res = await odd.request(`/callback?code=abc&state=${state}`, {}, env);
  expect(res.status).toBe(502);
  expect(String(logged.mock.calls[0]?.[1])).not.toContain("secret-at");
  logged.mockRestore();
});

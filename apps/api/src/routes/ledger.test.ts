import type { Insight, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const txn = (over: Partial<Transaction> = {}): Transaction => ({
  id: "t1",
  accountId: "a1",
  date: "2026-01-10",
  amountCents: -5_000,
  merchant: "Corner Market",
  rawDescription: "CORNER MARKET 01",
  categoryId: "c1",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

const insight: Insight = {
  key: "k1",
  kind: "data_hygiene",
  severity: "info",
  title: "Title",
  detail: "Detail",
  figures: [],
  subjectIds: [],
};

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([
    {
      id: "a1",
      source: "monarch",
      externalId: "e1",
      name: "Checking",
      institution: "Sample Bank",
      type: "cash",
      subtype: "checking",
      balanceCents: 100_000,
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ]);
  await store.upsertCategories([
    {
      id: "c1",
      name: "Groceries",
      group: "Food",
      kind: "expense",
      variability: null,
      rollover: false,
      emoji: "x",
      disabled: false,
    },
    {
      id: "c2",
      name: "Rent",
      group: "Home",
      kind: "expense",
      variability: null,
      rollover: false,
      emoji: "y",
      disabled: false,
    },
  ]);
  await store.upsertTransactions([
    txn(),
    txn({ id: "t2", date: "2026-01-20" }),
    txn({ id: "t3", date: "2026-03-01" }),
  ]);
  const app = ledgerRoutes(() => store);
  const get = (path: string) => app.request(path);
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
  return { store, get, send };
};

describe("GET /accounts", () => {
  it("lists accounts", async () => {
    const { get } = await setup();
    const res = await get("/accounts");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject([{ id: "a1", name: "Checking" }]);
  });
});

describe("GET /transactions", () => {
  it("filters by date and defaults the limit", async () => {
    const { get } = await setup();
    const res = await get("/transactions?from=2026-01-01&to=2026-01-31");
    const body = (await res.json()) as Transaction[];
    expect(body.map((t) => t.id)).toEqual(["t2", "t1"]);
  });

  it("applies accountId and limit", async () => {
    const { get } = await setup();
    const res = await get("/transactions?from=2026-01-01&to=2026-12-31&accountId=a1&limit=1");
    expect(((await res.json()) as Transaction[]).map((t) => t.id)).toEqual(["t3"]);
    const none = await get("/transactions?from=2026-01-01&to=2026-12-31&accountId=zz");
    expect(await none.json()).toEqual([]);
  });

  it.each([
    "/transactions?from=2026-1-01&to=2026-01-31",
    "/transactions?from=2026-02-30&to=2026-03-31",
    "/transactions?from=2026-01-01",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=0",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=501",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=abc",
    "/transactions?from=2026-02-01&to=2026-01-01",
  ])("rejects %s with 400", async (path) => {
    const { get } = await setup();
    expect((await get(path)).status).toBe(400);
  });

  it("accepts the maximum limit", async () => {
    const { get } = await setup();
    expect((await get("/transactions?from=2026-01-01&to=2026-01-31&limit=500")).status).toBe(200);
  });
});

describe("PATCH /transactions/:id", () => {
  it("writes an override that shows up in reads", async () => {
    const { get, send } = await setup();
    const res = await send("PATCH", "/transactions/t1", {
      categoryId: "c2",
      notes: "mine",
      reviewed: true,
    });
    expect(res.status).toBe(200);
    const list = (await (
      await get("/transactions?from=2026-01-01&to=2026-01-31")
    ).json()) as Transaction[];
    expect(list.find((t) => t.id === "t1")).toMatchObject({
      categoryId: "c2",
      notes: "mine",
      reviewed: true,
    });
  });

  it("returns 404 for an unknown transaction", async () => {
    const { send } = await setup();
    expect((await send("PATCH", "/transactions/nope", { notes: "x" })).status).toBe(404);
  });

  it.each([{ notes: 5 }, { reviewed: "yes" }, { categoryId: 3 }, {}, { other: 1 }])(
    "rejects body %j with 400",
    async (body) => {
      const { send } = await setup();
      expect((await send("PATCH", "/transactions/t1", body)).status).toBe(400);
    },
  );

  it("rejects invalid json with 400", async () => {
    const { store } = await setup();
    const res = await ledgerRoutes(() => store).request("/transactions/t1", {
      method: "PATCH",
      body: "{",
    });
    expect(res.status).toBe(400);
  });
});

describe("GET /snapshot", () => {
  it("returns the snapshot for the range", async () => {
    const { get } = await setup();
    const res = await get("/snapshot?from=2026-01-01&to=2026-01-31");
    const body = (await res.json()) as { asOf: string; transactions: Transaction[] };
    expect(body.asOf).toBe("2026-01-31");
    expect(body.transactions).toHaveLength(2);
  });

  it("rejects bad dates", async () => {
    const { get } = await setup();
    expect((await get("/snapshot?from=x&to=2026-01-31")).status).toBe(400);
  });
});

describe("insights", () => {
  it("lists insights and dismisses by key", async () => {
    const { store, get, send } = await setup();
    await store.saveInsights([insight]);
    expect(await (await get("/insights")).json()).toEqual([insight]);
    expect((await send("POST", "/insights/k1/dismiss")).status).toBe(200);
    expect(await (await get("/insights")).json()).toEqual([]);
  });

  it("returns 404 when dismissing an unknown key", async () => {
    const { send } = await setup();
    expect((await send("POST", "/insights/nope/dismiss")).status).toBe(404);
  });
});

describe("GET /sync-status", () => {
  it("returns last sync per source", async () => {
    const { store, get } = await setup();
    const run = {
      source: "monarch" as const,
      startedAt: "s",
      finishedAt: "f",
      ok: true,
      counts: { transactions: 2 },
    };
    await store.recordSync(run);
    expect(await (await get("/sync-status")).json()).toEqual({ monarch: run, snaptrade: null });
  });
});

describe("GET /net-worth", () => {
  it("returns points in range", async () => {
    const { store, get } = await setup();
    await store.replaceNetWorth("monarch", [
      { date: "2026-01-01", assetsCents: 100, liabilitiesCents: -10 },
      { date: "2026-05-01", assetsCents: 200, liabilitiesCents: -10 },
    ]);
    const res = await get("/net-worth?from=2026-01-01&to=2026-02-01");
    expect(await res.json()).toEqual([
      { date: "2026-01-01", assetsCents: 100, liabilitiesCents: -10 },
    ]);
  });

  it("rejects bad dates", async () => {
    const { get } = await setup();
    expect((await get("/net-worth?from=x&to=2026-01-31")).status).toBe(400);
  });
});

import { readFileSync } from "node:fs";
import type { BaselineStore, PaperRun, SpendEntry, SpendLedger } from "@finances/core";
import { Hono } from "hono";
import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import type { AccessVariables } from "../access.ts";
import { d1Baseline } from "../db/baseline.ts";
import { baselineRoutes, parseRun } from "./baseline.ts";

const CONTRACT = new URL("../../../../baseline/contract/paper_run.json", import.meta.url);

const body = (over: Record<string, unknown> = {}): PaperRun =>
  ({
    id: "baseline-2026-01-05",
    runAt: "2026-01-05T14:30:00.000Z",
    strategy: "ai-hedge-fund-weekly",
    model: "test-model",
    equityCents: 10_000_000,
    benchmarkSymbol: "SPY",
    benchmarkEquityCents: 10_000_000,
    llmCostCents: 40,
    proposals: [
      {
        symbol: "AAA",
        side: "buy",
        notionalCents: 150_000,
        thesis: "cheap",
        exitCondition: "weekly",
      },
    ],
    ...over,
  }) as PaperRun;

const noSpend: SpendLedger = { record: async () => {}, monthTotal: async () => 0 };

const mount = (store: BaselineStore, spend: SpendLedger) =>
  new Hono<{ Variables: AccessVariables }>()
    .use(async (c, next) => {
      c.set("machine", c.req.header("x-machine") === "1");
      await next();
    })
    .route(
      "/",
      baselineRoutes(
        () => store,
        () => spend,
      ),
    );

const setup = () => {
  const store = d1Baseline(testD1());
  const entries: SpendEntry[] = [];
  const spend: SpendLedger = {
    record: async (e) => {
      entries.push(e);
    },
    monthTotal: async () => 0,
  };
  return { store, app: mount(store, spend), entries };
};

const post = (app: ReturnType<typeof setup>["app"], payload: unknown, machine = true) =>
  app.request("/runs", {
    method: "POST",
    headers: { "content-type": "application/json", ...(machine ? { "x-machine": "1" } : {}) },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });

it("stores a valid run for the machine token", async () => {
  const { app, store, entries } = setup();
  const res = await post(app, body());
  expect(res.status).toBe(201);
  expect((await store.runs(5)).map((r) => r.id)).toEqual(["baseline-2026-01-05"]);
  expect(entries).toHaveLength(1);
});

it("refuses a caller that is not the machine, and stores nothing", async () => {
  const { app, store, entries } = setup();
  expect((await post(app, body(), false)).status).toBe(403);
  expect(await store.runs(5)).toEqual([]);
  expect(entries).toEqual([]);
});

it("records no spend for a rejected run", async () => {
  const { app, entries } = setup();
  await post(app, body({ llmCostCents: -1 }));
  expect(entries).toEqual([]);
});

it.each([
  ["not json", "{"],
  ["a non-object", []],
  ["a missing id", body({ id: undefined })],
  ["float cents", body({ equityCents: 1.5 })],
  ["string cents", body({ benchmarkEquityCents: "100" })],
  [
    "a bad side",
    body({
      proposals: [{ symbol: "A", side: "short", notionalCents: 1, thesis: "", exitCondition: "" }],
    }),
  ],
  [
    "negative notional",
    body({
      proposals: [{ symbol: "A", side: "buy", notionalCents: -1, thesis: "", exitCondition: "" }],
    }),
  ],
  ["proposals not an array", body({ proposals: {} })],
  ["a missing llm cost", body({ llmCostCents: undefined })],
  ["a fractional llm cost", body({ llmCostCents: 0.5 })],
  ["a negative llm cost", body({ llmCostCents: -1 })],
  ["a bad timestamp", body({ runAt: "yesterday" })],
])("rejects %s with 400", async (_name, payload) => {
  const { app, store } = setup();
  const res = await post(app, payload);
  expect(res.status).toBe(400);
  expect(await store.runs(5)).toEqual([]);
});

it("lists runs newest first, 26 by default", async () => {
  const { app, store } = setup();
  for (let i = 0; i < 30; i++) {
    const day = String(i + 1).padStart(2, "0");
    await store.saveRun(body({ id: `r${day}`, runAt: `2026-02-${day}T14:30:00.000Z` }));
  }
  const all = (await (await app.request("/runs")).json()) as PaperRun[];
  expect(all).toHaveLength(26);
  expect(all[0]?.id).toBe("r30");
  const some = (await (await app.request("/runs?limit=3")).json()) as PaperRun[];
  expect(some.map((r) => r.id)).toEqual(["r30", "r29", "r28"]);
});

it("rejects a bad limit", async () => {
  const { app } = setup();
  expect((await app.request("/runs?limit=abc")).status).toBe(400);
  expect((await app.request("/runs?limit=0")).status).toBe(400);
  expect((await app.request("/runs?limit=261")).status).toBe(400);
});

it("lets anyone past the guard read", async () => {
  const app = mount({ saveRun: async () => {}, runs: async () => [] }, noSpend);
  expect((await app.request("/runs")).status).toBe(200);
});

it("accepts the run the Python runner produces", async () => {
  const fixture = JSON.parse(readFileSync(CONTRACT, "utf8"));
  expect(parseRun(fixture)).toEqual(fixture);
  const { app, store } = setup();
  expect((await post(app, fixture)).status).toBe(201);
  expect(await store.runs(1)).toEqual([fixture]);
});

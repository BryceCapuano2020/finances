import type { BaselineStore, PaperRun, SpendEntry, SpendLedger } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Baseline } from "../db/baseline.ts";
import { baselineRoutes } from "./baseline.ts";

const TOKEN = "test-token";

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

const setup = () => {
  const store = d1Baseline(testD1());
  const entries: SpendEntry[] = [];
  const spend: SpendLedger = {
    record: async (e) => {
      entries.push(e);
    },
    monthTotal: async () => 0,
  };
  const app = baselineRoutes(
    () => store,
    () => TOKEN,
    () => spend,
  );
  return { store, app, entries };
};

const post = (app: ReturnType<typeof setup>["app"], payload: unknown, auth?: string) =>
  app.request("/runs", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(payload),
  });

it("stores a valid run for the right token", async () => {
  const { app, store } = setup();
  const res = await post(app, body(), `Bearer ${TOKEN}`);
  expect(res.status).toBe(201);
  expect((await store.runs(5)).map((r) => r.id)).toEqual(["baseline-2026-01-05"]);
});

it("records the run's LLM cost in the spend ledger", async () => {
  const { app, entries } = setup();
  await post(app, body(), `Bearer ${TOKEN}`);
  expect(entries).toEqual([
    { at: "2026-01-05T14:30:00.000Z", feature: "baseline", model: "test-model", costCents: 40 },
  ]);
});

it("records spend once when the same run is posted again", async () => {
  const { app, store, entries } = setup();
  await post(app, body(), `Bearer ${TOKEN}`);
  const again = await post(app, body({ equityCents: 9_900_000 }), `Bearer ${TOKEN}`);
  expect(again.status).toBe(201);
  expect(entries).toHaveLength(1);
  expect((await store.runs(5))[0]?.equityCents).toBe(9_900_000);
});

it("records no spend for a rejected run", async () => {
  const { app, entries } = setup();
  await post(app, body(), "Bearer nope");
  await post(app, body({ llmCostCents: -1 }), `Bearer ${TOKEN}`);
  expect(entries).toEqual([]);
});

it("rejects a missing, wrong or malformed token", async () => {
  const { app, store } = setup();
  expect((await post(app, body())).status).toBe(401);
  expect((await post(app, body(), "Bearer nope")).status).toBe(401);
  expect((await post(app, body(), TOKEN)).status).toBe(401);
  expect((await post(app, body(), `Bearer ${TOKEN}x`)).status).toBe(401);
  expect(await store.runs(5)).toEqual([]);
});

it("rejects every token when none is configured", async () => {
  const store = d1Baseline(testD1());
  const app = baselineRoutes(
    () => store,
    () => "",
    () => ({ record: async () => {}, monthTotal: async () => 0 }),
  );
  expect((await post(app, body(), "Bearer ")).status).toBe(401);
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
  const res =
    typeof payload === "string"
      ? await app.request("/runs", {
          method: "POST",
          headers: { authorization: `Bearer ${TOKEN}` },
          body: payload,
        })
      : await post(app, payload, `Bearer ${TOKEN}`);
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

it("falls back to the default for a bad limit", async () => {
  const { app } = setup();
  expect((await app.request("/runs?limit=abc")).status).toBe(200);
  expect((await app.request("/runs?limit=-4")).status).toBe(200);
});

it("does not need the token to read", async () => {
  const stub: BaselineStore = { saveRun: async () => {}, runs: async () => [] };
  const app = baselineRoutes(
    () => stub,
    () => TOKEN,
    () => ({ record: async () => {}, monthTotal: async () => 0 }),
  );
  expect((await app.request("/runs")).status).toBe(200);
});

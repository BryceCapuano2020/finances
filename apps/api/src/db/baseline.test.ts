import type { PaperRun, SpendEntry } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Baseline, recordRun } from "./baseline.ts";

const run = (id: string, runAt: string): PaperRun => ({
  id,
  runAt,
  strategy: "ai-hedge-fund-weekly",
  model: "test-model",
  equityCents: 10_000_000,
  benchmarkSymbol: "SPY",
  benchmarkEquityCents: 10_050_000,
  llmCostCents: 42,
  proposals: [
    {
      symbol: "AAA",
      side: "buy",
      notionalCents: 150_000,
      thesis: "cheap",
      exitCondition: "weekly",
    },
  ],
});

it("round-trips a run with its proposals", async () => {
  const store = d1Baseline(testD1());
  await store.saveRun(run("r1", "2026-01-05T14:30:00.000Z"));
  expect(await store.runs(10)).toEqual([run("r1", "2026-01-05T14:30:00.000Z")]);
});

it("returns the newest runs first and honors the limit", async () => {
  const store = d1Baseline(testD1());
  await store.saveRun(run("r1", "2026-01-05T14:30:00.000Z"));
  await store.saveRun(run("r2", "2026-01-12T14:30:00.000Z"));
  await store.saveRun(run("r3", "2026-01-19T14:30:00.000Z"));
  expect((await store.runs(2)).map((r) => r.id)).toEqual(["r3", "r2"]);
});

it("replaces a run saved twice under the same id", async () => {
  const store = d1Baseline(testD1());
  await store.saveRun(run("r1", "2026-01-05T14:30:00.000Z"));
  await store.saveRun({ ...run("r1", "2026-01-05T14:30:00.000Z"), equityCents: 9_900_000 });
  const runs = await store.runs(10);
  expect(runs).toHaveLength(1);
  expect(runs[0]?.equityCents).toBe(9_900_000);
});

const ledger = () => {
  const entries: SpendEntry[] = [];
  return {
    entries,
    spend: {
      record: async (e: SpendEntry) => {
        entries.push(e);
      },
      monthTotal: async () => 0,
    },
  };
};

it("recordRun saves the run and records its spend", async () => {
  const store = d1Baseline(testD1());
  const { entries, spend } = ledger();
  await recordRun(store, spend, run("r1", "2026-01-05T14:30:00.000Z"));
  expect(await store.runs(5)).toHaveLength(1);
  expect(entries).toEqual([
    { at: "2026-01-05T14:30:00.000Z", feature: "baseline", model: "test-model", costCents: 42 },
  ]);
});

it("recordRun records spend once when a run id is posted again", async () => {
  const store = d1Baseline(testD1());
  const { entries, spend } = ledger();
  await recordRun(store, spend, run("r1", "2026-01-05T14:30:00.000Z"));
  await recordRun(store, spend, { ...run("r1", "2026-01-05T14:30:00.000Z"), equityCents: 1 });
  expect(entries).toHaveLength(1);
  expect((await store.runs(5))[0]?.equityCents).toBe(1);
});

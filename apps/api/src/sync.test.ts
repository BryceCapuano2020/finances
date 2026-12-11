import type { Insight, LedgerStore, Snapshot, Source, SyncResult } from "@finances/core";
import { expect, it } from "vitest";
import { runSync } from "./sync.ts";

const emptySnapshot: Snapshot = {
  asOf: "2030-01-31",
  accounts: [],
  categories: [],
  transactions: [],
  budget: [],
  recurring: [],
  goals: [],
  rules: [],
  holdings: [],
};

const fakeStore = () => {
  const recorded: SyncResult[] = [];
  const saved: Insight[][] = [];
  const store = {
    recordSync: async (r: SyncResult) => void recorded.push(r),
    snapshot: async () => emptySnapshot,
    saveInsights: async (i: Insight[]) => void saved.push(i),
  } as unknown as LedgerStore;
  return { store, recorded, saved };
};

const source = (name: Source["name"], sync: Source["sync"]): Source => ({ name, sync });

it("records each source and keeps going after a failure", async () => {
  const { store, recorded, saved } = fakeStore();
  const ok = source("monarch", async () => ({
    source: "monarch",
    ok: true,
    counts: { accounts: 2 },
  }));
  const bad = source("snaptrade", async () => {
    throw new Error("boom");
  });
  let tick = 0;
  const now = () => `2030-01-31T00:00:0${tick++}Z`;

  await runSync(store, [bad, ok], "2030-01-31", now);

  expect(recorded).toEqual([
    {
      source: "snaptrade",
      ok: false,
      counts: {},
      error: "boom",
      startedAt: "2030-01-31T00:00:00Z",
      finishedAt: "2030-01-31T00:00:01Z",
    },
    {
      source: "monarch",
      ok: true,
      counts: { accounts: 2 },
      startedAt: "2030-01-31T00:00:02Z",
      finishedAt: "2030-01-31T00:00:03Z",
    },
  ]);
  expect(saved).toEqual([[]]);
});

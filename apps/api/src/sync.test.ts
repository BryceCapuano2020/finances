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
    recordBalances: async () => {},
    replaceAutoTransferPairs: async () => {},
    replacePaybackSuggestions: async () => {},
    replaceRecurring: async () => {},
    recurringMarks: async () => ({ confirmed: [], rejected: [] }),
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

it("saves recategorized transactions before running detectors", async () => {
  const { store } = fakeStore();
  const upserted: unknown[] = [];
  Object.assign(store, { upsertTransactions: async (t: unknown[]) => void upserted.push(t) });
  const changed = { id: "t1", categoryId: "c1" } as never;
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "2030-01-31T00:00:00Z",
    () => [changed],
  );
  expect(upserted).toEqual([[changed]]);
});

it("skips the write when nothing changed", async () => {
  const { store } = fakeStore();
  const upserted: unknown[] = [];
  Object.assign(store, { upsertTransactions: async (t: unknown[]) => void upserted.push(t) });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "2030-01-31T00:00:00Z",
    () => [],
  );
  expect(upserted).toEqual([]);
});

it("records today's balance for every open account after syncing", async () => {
  const { store } = fakeStore();
  const recorded: unknown[] = [];
  const accounts = [
    { id: "a1", name: "One", balanceCents: 1000 },
    { id: "a2", name: "Two", balanceCents: -500 },
    { id: "a3", name: "Three", balanceCents: 9, closedOn: "2030-01-01" },
  ];
  Object.assign(store, {
    snapshot: async () => ({ ...emptySnapshot, accounts }),
    recordBalances: async (b: unknown[]) => void recorded.push(b),
  });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "t",
    () => [],
  );
  expect(recorded).toEqual([
    [
      { accountId: "a1", date: "2030-01-31", balanceCents: 1000 },
      { accountId: "a2", date: "2030-01-31", balanceCents: -500 },
    ],
  ]);
});

it("saves auto transfer pairs and payback suggestions after categorizing", async () => {
  const { store } = fakeStore();
  const pairs: unknown[] = [];
  const paybacks: unknown[] = [];
  const tx = (id: string, accountId: string, amountCents: number) =>
    ({
      id,
      accountId,
      date: "2030-01-20",
      amountCents,
      merchant: "Move",
      rawDescription: "",
      providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
      categoryId: null,
      notes: "",
      pending: false,
      reviewed: true,
    }) as never;
  Object.assign(store, {
    snapshot: async () => ({
      ...emptySnapshot,
      accounts: [
        { id: "chk", name: "Checking", type: "cash", balanceCents: 0 },
        { id: "sav", name: "Savings", type: "cash", balanceCents: 0 },
      ],
      transactions: [tx("out", "chk", -50_000), tx("in", "sav", 50_000)],
    }),
    replaceAutoTransferPairs: async (p: unknown[]) => void pairs.push(p),
    replacePaybackSuggestions: async (p: unknown[]) => void paybacks.push(p),
  });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "t",
    () => [],
  );
  expect(pairs).toHaveLength(1);
  expect((pairs[0] as { outId: string; inId: string }[])[0]).toMatchObject({
    outId: "out",
    inId: "in",
  });
  expect(paybacks).toEqual([[]]);
});

const row = (
  id: string,
  date: string,
  amountCents: number,
  categoryId: string,
  merchant = "Shop",
) =>
  ({
    id,
    accountId: "chk",
    date,
    amountCents,
    merchant,
    rawDescription: "",
    categoryId,
    notes: "",
    pending: false,
    reviewed: true,
  }) as never;

it("writes detected recurring bills with the owner's marks", async () => {
  const { store } = fakeStore();
  const written: unknown[][] = [];
  Object.assign(store, {
    snapshot: async () => ({
      ...emptySnapshot,
      categories: [{ id: "net", name: "Internet", kind: "expense", variability: "fixed" }],
      transactions: ["2029-10-05", "2029-11-05", "2029-12-05", "2030-01-05"].map((d, i) =>
        row(`n${i}`, d, -5_000, "net", "Fiber Co"),
      ),
    }),
    replaceRecurring: async (source: string, streams: unknown[]) => {
      expect(source).toBe("detected");
      written.push(streams);
    },
  });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "t",
    () => [],
  );
  expect(written).toHaveLength(1);
  expect(written[0]).toHaveLength(1);
  expect(written[0]?.[0]).toMatchObject({ merchant: "Fiber Co", cadence: "monthly" });

  written.length = 0;
  Object.assign(store, {
    recurringMarks: async () => ({ confirmed: [], rejected: ["fiber co|net"] }),
  });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "t",
    () => [],
  );
  expect(written[0]).toEqual([]);
});

it("sends a refund bigger than its category's spending back to review", async () => {
  const { store } = fakeStore();
  const upserts: { id: string; reviewed: boolean }[][] = [];
  Object.assign(store, {
    snapshot: async () => ({
      ...emptySnapshot,
      categories: [{ id: "misc", name: "Miscellaneous", kind: "expense", variability: "flexible" }],
      transactions: [
        row("big", "2030-01-04", 500_000, "misc"),
        row("small", "2030-01-06", -2_000, "misc"),
      ],
    }),
    upsertTransactions: async (t: { id: string; reviewed: boolean }[]) => void upserts.push(t),
  });
  await runSync(
    store,
    [],
    "2030-01-31",
    () => "t",
    () => [],
  );
  expect(upserts.flat().map((t) => [t.id, t.reviewed])).toEqual([["big", false]]);
});

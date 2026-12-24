import { describe, expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const balance = (accountId: string, date: string, balanceCents: number) => ({
  accountId,
  date,
  balanceCents,
});

const setup = async () => {
  const db = testD1();
  const store = d1Ledger(db);
  await store.upsertAccounts([
    makeAccount({ id: "i1", externalId: "i1", type: "investment", source: "plaid" }),
    makeAccount({
      id: "i2",
      externalId: "i2",
      type: "investment",
      source: "plaid",
      balanceCents: 0,
    }),
    makeAccount({ id: "c1", externalId: "c1", type: "cash", source: "plaid" }),
  ]);
  const app = ledgerRoutes(() => store);
  const get = async (query: string) => {
    const res = await app.request(`/investments/performance?${query}`);
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const live = (cents: number) =>
    store.upsertAccounts([
      makeAccount({
        id: "i1",
        externalId: "i1",
        type: "investment",
        source: "plaid",
        balanceCents: cents,
      }),
    ]);
  const addFlow = (accountId: string, date: string, amountCents: number) =>
    db
      .prepare(
        "INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES (?, ?, ?, ?)",
      )
      .bind(`${accountId}:${date}`, accountId, date, amountCents)
      .run();
  const knowDeposits = (accountId: string, since: string, checkedOn: string) =>
    db
      .prepare(
        "INSERT INTO plaid_account_listings (account_id, listed_on, deposits_known_since, deposits_checked_on) VALUES (?, ?, ?, ?)",
      )
      .bind(accountId, since, since, checkedOn)
      .run();
  const addPrice = (date: string, closeCents: number) =>
    db
      .prepare("INSERT INTO prices (symbol, date, close_cents) VALUES ('SPY', ?, ?)")
      .bind(date, closeCents)
      .run();
  const read = async () => {
    for (const id of ["i1", "i2"]) await knowDeposits(id, "2025-01-01", "2026-02-01");
  };
  return { store, get, live, addFlow, addPrice, knowDeposits, read };
};

const range = "from=2026-01-01&to=2026-02-01";

const seedGrowth = async (s: Awaited<ReturnType<typeof setup>>) => {
  await s.store.recordBalances([
    balance("i1", "2026-01-01", 100_000),
    balance("i1", "2026-01-15", 105_000),
    balance("i1", "2026-02-01", 115_500),
    balance("c1", "2026-01-01", 9_999_999),
  ]);
  await s.live(115_500);
  await s.addFlow("i1", "2026-01-15", 5_000);
  await s.addPrice("2026-01-01", 40_000);
  await s.addPrice("2026-02-01", 44_000);
  await s.read();
};

describe("GET /investments/performance", () => {
  it("returns twr, benchmark, contributions and the value series", async () => {
    const s = await setup();
    await seedGrowth(s);
    const { status, body } = await s.get(range);
    expect(status).toBe(200);
    expect(body.twr.total).toBeCloseTo(0.1, 6);
    expect(body.twr.annualized).toBeNull();
    expect(body.contributions).toEqual({ inCents: 5_000, outCents: 0, netCents: 5_000 });
    expect(body.series).toEqual([
      { date: "2026-01-01", valueCents: 100_000 },
      { date: "2026-01-15", valueCents: 105_000 },
      { date: "2026-02-01", valueCents: 115_500 },
    ]);
    expect(body.benchmark.symbol).toBe("SPY");
    expect(body.benchmark.twr.total).toBeCloseTo(0.1, 6);
    expect(body.benchmark.series).toHaveLength(32);
    expect(body.benchmark.series.at(-1)).toEqual({ date: "2026-02-01", valueCents: 115_500 });
    expect(body.availability).toEqual({ balances: true, flows: true, prices: true });
  });

  it("shows a market change once the sync says how far back deposits are known", async () => {
    const s = await setup();
    await s.store.recordBalances([balance("i1", "2026-01-01", 100_000)]);
    await s.live(110_000);
    const market = async () => (await s.get(range)).body.accounts[0].marketChangeCents;
    expect(await market()).toBeNull();
    await s.knowDeposits("i1", "2025-01-01", "2026-02-01");
    expect(await market()).toBe(10_000);
  });

  it("holds a disconnected account flat and leaves out closed and non-investment accounts", async () => {
    const s = await setup();
    await s.store.recordBalances([
      balance("i1", "2026-01-01", 100_000),
      balance("i2", "2026-01-01", 50_000),
    ]);
    await s.live(100_000);
    await s.store.closeAccounts(["i2"], "2026-01-10");
    const { body } = await s.get(range);
    expect(body.series).toEqual([
      { date: "2026-01-01", valueCents: 100_000 },
      { date: "2026-02-01", valueCents: 100_000 },
    ]);
  });

  it("leaves out hidden accounts from every figure", async () => {
    const s = await setup();
    await s.read();
    await s.store.recordBalances([
      balance("i1", "2026-01-01", 100_000),
      balance("i2", "2026-01-01", 50_000),
    ]);
    await s.live(100_000);
    await s.addFlow("i2", "2026-01-10", 9_000);
    await s.store.updateAccount("i2", { hidden: true });
    const { body } = await s.get(range);
    expect(body.series.map((p: { valueCents: number }) => p.valueCents)).toEqual([
      100_000, 100_000,
    ]);
    expect(body.contributions.inCents).toBe(0);
  });

  it("counts flows only for open investment accounts", async () => {
    const s = await setup();
    await seedGrowth(s);
    await s.addFlow("c1", "2026-01-10", 700_000);
    expect((await s.get(range)).body.contributions.inCents).toBe(5_000);
  });

  it("ends the series on the live value of accounts that have history, without a spike", async () => {
    const s = await setup();
    await seedGrowth(s);
    await s.live(120_000);
    await s.store.upsertAccounts([
      makeAccount({
        id: "i2",
        externalId: "i2",
        type: "investment",
        source: "plaid",
        balanceCents: 30_000,
      }),
    ]);
    const { body } = await s.get(range);
    expect(body.portfolioValueCents).toBe(150_000);
    expect(body.series.at(-1)).toEqual({ date: "2026-02-01", valueCents: 120_000 });
  });

  it("keeps history when the range ends before the latest balance", async () => {
    const s = await setup();
    await seedGrowth(s);
    await s.live(999_000);
    const { body } = await s.get("from=2026-01-01&to=2026-01-20");
    expect(body.series.at(-1)).toEqual({ date: "2026-01-20", valueCents: 105_000 });
    expect(body.portfolioValueCents).toBe(999_000);
  });

  it("reports no prices as a missing benchmark", async () => {
    const s = await setup();
    await s.read();
    await s.store.recordBalances([
      balance("i1", "2026-01-01", 100_000),
      balance("i1", "2026-02-01", 110_000),
    ]);
    await s.live(110_000);
    const { body } = await s.get(range);
    expect(body.benchmark).toBeNull();
    expect(body.twr.total).toBeCloseTo(0.1, 6);
    expect(body.contributions).toEqual({ inCents: 0, outCents: 0, netCents: 0 });
    expect(body.availability).toEqual({ balances: true, flows: true, prices: false });
  });

  it("returns an empty state with no investment balances", async () => {
    const s = await setup();
    const { status, body } = await s.get(range);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      series: [],
      portfolioValueCents: 100_000,
      twr: null,
      benchmark: null,
      contributions: null,
      availability: { balances: false, flows: false, prices: false },
    });
  });

  it("annualizes ranges longer than a year", async () => {
    const s = await setup();
    await s.knowDeposits("i1", "2025-01-01", "2026-06-01");
    await s.knowDeposits("i2", "2025-01-01", "2026-06-01");
    await s.store.recordBalances([
      balance("i1", "2025-01-01", 100_000),
      balance("i1", "2026-06-01", 121_000),
    ]);
    await s.live(121_000);
    const { body } = await s.get("from=2025-01-01&to=2026-06-01");
    expect(body.twr.annualized).not.toBeNull();
  });

  it.each([
    "from=2026-1-01&to=2026-02-01",
    "from=2026-02-01&to=2026-01-01",
    "from=2026-01-01",
    "from=2020-01-01&to=2026-01-02",
  ])("rejects %s with 400", async (query) => {
    const s = await setup();
    expect((await s.get(query)).status).toBe(400);
  });

  it("accepts a five year range", async () => {
    const s = await setup();
    expect((await s.get("from=2021-01-01&to=2026-01-01")).status).toBe(200);
  });
});

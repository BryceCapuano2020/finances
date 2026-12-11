import type { Account, BudgetLine, Category, Holding, Insight, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const account = (over: Partial<Account> = {}): Account => ({
  id: "a1",
  source: "monarch",
  externalId: "ext-a1",
  name: "Everyday Checking",
  institution: "Sample Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 100_000,
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

const category = (over: Partial<Category> = {}): Category => ({
  id: "c1",
  name: "Groceries",
  group: "Food",
  kind: "expense",
  variability: "flexible",
  rollover: true,
  emoji: "x",
  disabled: false,
  ...over,
});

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

const insight = (over: Partial<Insight> = {}): Insight => ({
  key: "k1",
  kind: "budget_drift",
  severity: "warn",
  title: "Title",
  detail: "Detail",
  figures: [{ label: "Over", cents: 1_000 }],
  subjectIds: ["c1"],
  ...over,
});

const setup = async () => {
  const ledger = d1Ledger(testD1());
  await ledger.upsertAccounts([account(), account({ id: "a2", externalId: "ext-a2" })]);
  await ledger.upsertCategories([category(), category({ id: "c2", name: "Rent" })]);
  return ledger;
};

describe("accounts and categories", () => {
  it("upserts accounts by id", async () => {
    const ledger = await setup();
    await ledger.upsertAccounts([account({ balanceCents: 250_000, name: "Renamed" })]);
    const snap = await ledger.snapshot("2026-01-01", "2026-01-31");
    expect(snap.accounts).toHaveLength(2);
    expect(snap.accounts.find((a) => a.id === "a1")).toEqual(
      account({ balanceCents: 250_000, name: "Renamed" }),
    );
  });

  it("round trips categories with booleans and null variability", async () => {
    const ledger = await setup();
    await ledger.upsertCategories([category({ id: "c3", variability: null, disabled: true })]);
    const snap = await ledger.snapshot("2026-01-01", "2026-01-31");
    expect(snap.categories.find((c) => c.id === "c3")).toEqual(
      category({ id: "c3", variability: null, disabled: true }),
    );
    expect(snap.categories.find((c) => c.id === "c1")?.rollover).toBe(true);
  });
});

describe("accounts()", () => {
  it("lists accounts ordered by id", async () => {
    const ledger = await setup();
    expect((await ledger.accounts()).map((a) => a.id)).toEqual(["a1", "a2"]);
  });
});

describe("transactions", () => {
  it("upserts, filters by date range, account and limit", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([
      txn(),
      txn({ id: "t2", date: "2026-01-20" }),
      txn({ id: "t3", date: "2026-02-20" }),
      txn({ id: "t4", date: "2026-01-15", accountId: "a2", pending: true }),
    ]);
    await ledger.upsertTransactions([txn({ id: "t1", amountCents: -7_000 })]);
    const all = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 100 });
    expect(all.map((t) => t.id)).toEqual(["t2", "t4", "t1"]);
    expect(all.find((t) => t.id === "t1")?.amountCents).toBe(-7_000);
    expect(all.find((t) => t.id === "t4")?.pending).toBe(true);
    const one = await ledger.transactions({
      from: "2026-01-01",
      to: "2026-01-31",
      accountId: "a2",
      limit: 100,
    });
    expect(one.map((t) => t.id)).toEqual(["t4"]);
    const limited = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 1 });
    expect(limited.map((t) => t.id)).toEqual(["t2"]);
  });

  it("applies overrides on reads and keeps them across upserts", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn()]);
    await ledger.setOverride("t1", { categoryId: "c2", notes: "mine", reviewed: true });
    await ledger.upsertTransactions([txn({ categoryId: "c1", notes: "synced", reviewed: false })]);
    const [row] = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 10 });
    expect(row).toMatchObject({ categoryId: "c2", notes: "mine", reviewed: true });
    const snap = await ledger.snapshot("2026-01-01", "2026-01-31");
    expect(snap.transactions[0]).toMatchObject({ categoryId: "c2", notes: "mine", reviewed: true });
  });

  it("setOverride reports whether the transaction exists", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn()]);
    expect(await ledger.setOverride("t1", { notes: "x" })).toBe(true);
    expect(await ledger.setOverride("nope", { notes: "x" })).toBe(false);
  });

  it("merges partial overrides", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ notes: "synced" })]);
    await ledger.setOverride("t1", { notes: "mine" });
    await ledger.setOverride("t1", { reviewed: true });
    const [row] = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 10 });
    expect(row).toMatchObject({ categoryId: "c1", notes: "mine", reviewed: true });
  });
});

describe("snapshot", () => {
  it("returns the whole ledger with transactions filtered by date", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn(), txn({ id: "t2", date: "2026-03-01" })]);
    const budget: BudgetLine[] = [
      { month: "2026-01", categoryId: "c1", plannedCents: 40_000, rolloverCents: 500 },
    ];
    await ledger.replaceBudget("2026-01", budget);
    const holdings: Holding[] = [
      { accountId: "a1", symbol: "ABC", quantity: 1.5, valueCents: 9_000, costBasisCents: null },
    ];
    await ledger.replaceHoldings("a1", holdings);
    const snap = await ledger.snapshot("2026-01-01", "2026-01-31");
    expect(snap.asOf).toBe("2026-01-31");
    expect(snap.transactions.map((t) => t.id)).toEqual(["t1"]);
    expect(snap.budget).toEqual(budget);
    expect(snap.holdings).toEqual(holdings);
  });
});

describe("replace operations", () => {
  it("replaceBudget replaces only the given month", async () => {
    const ledger = await setup();
    await ledger.replaceBudget("2026-01", [
      { month: "2026-01", categoryId: "c1", plannedCents: 1, rolloverCents: 0 },
      { month: "2026-01", categoryId: "c2", plannedCents: 2, rolloverCents: 0 },
    ]);
    await ledger.replaceBudget("2026-02", [
      { month: "2026-02", categoryId: "c1", plannedCents: 3, rolloverCents: 0 },
    ]);
    await ledger.replaceBudget("2026-01", [
      { month: "2026-01", categoryId: "c1", plannedCents: 9, rolloverCents: 0 },
    ]);
    const { budget } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(budget.map((b) => [b.month, b.categoryId, b.plannedCents])).toEqual([
      ["2026-01", "c1", 9],
      ["2026-02", "c1", 3],
    ]);
  });

  it("replaceHoldings replaces only the given account", async () => {
    const ledger = await setup();
    const h = (accountId: string, symbol: string): Holding => ({
      accountId,
      symbol,
      quantity: 2,
      valueCents: 100,
      costBasisCents: 50,
    });
    await ledger.replaceHoldings("a1", [h("a1", "AAA"), h("a1", "BBB")]);
    await ledger.replaceHoldings("a2", [h("a2", "CCC")]);
    await ledger.replaceHoldings("a1", [h("a1", "DDD")]);
    const { holdings } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(holdings.map((x) => x.symbol).sort()).toEqual(["CCC", "DDD"]);
  });

  it("replaceRecurring, replaceGoals and replaceRules replace by source", async () => {
    const ledger = await setup();
    const stream = (id: string) => ({
      id,
      merchant: "Gym",
      cadence: "monthly" as const,
      amountCents: -3_000,
      accountId: "a1",
      categoryId: null,
      lastDate: "2026-01-01",
      nextDate: null,
    });
    const goal = (id: string) => ({
      id,
      name: "Trip",
      targetCents: 100_000,
      currentCents: 10_000,
      monthlyPlannedCents: 5_000,
    });
    const rule = (id: string) => ({
      id,
      criteria: { merchant: { op: "contains" as const, value: "Market" } },
      actions: { setCategoryId: "c1", addTags: ["x"] },
    });
    await ledger.replaceRecurring("monarch", [stream("r1"), stream("r2")]);
    await ledger.replaceRecurring("snaptrade", [stream("r3")]);
    await ledger.replaceRecurring("monarch", [stream("r4")]);
    await ledger.replaceGoals("monarch", [goal("g1")]);
    await ledger.replaceGoals("monarch", [goal("g2")]);
    await ledger.replaceRules("monarch", [rule("u1")]);
    await ledger.replaceRules("monarch", [rule("u2")]);
    const snap = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snap.recurring.map((r) => r.id).sort()).toEqual(["r3", "r4"]);
    expect(snap.recurring.find((r) => r.id === "r4")).toEqual(stream("r4"));
    expect(snap.goals).toEqual([goal("g2")]);
    expect(snap.rules).toEqual([rule("u2")]);
  });
});

describe("sync runs", () => {
  it("returns null before any run and the latest run after", async () => {
    const ledger = await setup();
    expect(await ledger.lastSync("monarch")).toBeNull();
    const base = { source: "monarch" as const, startedAt: "s", finishedAt: "f", counts: { a: 1 } };
    await ledger.recordSync({ ...base, ok: true });
    await ledger.recordSync({ ...base, ok: false, counts: {}, error: "boom" });
    expect(await ledger.lastSync("monarch")).toEqual({
      ...base,
      ok: false,
      counts: {},
      error: "boom",
    });
    expect(await ledger.lastSync("snaptrade")).toBeNull();
  });

  it("omits error when the run succeeded", async () => {
    const ledger = await setup();
    const result = {
      source: "snaptrade" as const,
      startedAt: "s",
      finishedAt: "f",
      ok: true,
      counts: {},
    };
    await ledger.recordSync(result);
    expect(await ledger.lastSync("snaptrade")).toEqual(result);
  });
});

describe("insights", () => {
  it("saves, updates by key and keeps first_seen_at", async () => {
    const db = testD1();
    const ledger = d1Ledger(db);
    await ledger.saveInsights([insight()]);
    await db.prepare("UPDATE insights SET first_seen_at = 'old'").run();
    await ledger.saveInsights([insight({ title: "New title", severity: "act" })]);
    expect(await ledger.insights()).toEqual([insight({ title: "New title", severity: "act" })]);
    const row = await db.prepare("SELECT first_seen_at FROM insights").first<{
      first_seen_at: string;
    }>();
    expect(row?.first_seen_at).toBe("old");
  });

  it("deletes non-dismissed insights that are gone and keeps dismissed ones", async () => {
    const ledger = await setup();
    await ledger.saveInsights([
      insight({ key: "a" }),
      insight({ key: "b" }),
      insight({ key: "c" }),
    ]);
    await ledger.dismissInsight("c");
    await ledger.saveInsights([insight({ key: "a" })]);
    expect((await ledger.insights()).map((i) => i.key)).toEqual(["a"]);
    await ledger.saveInsights([insight({ key: "a" }), insight({ key: "c" })]);
    expect((await ledger.insights()).map((i) => i.key)).toEqual(["a"]);
    await ledger.saveInsights([]);
    expect(await ledger.insights()).toEqual([]);
  });

  it("dismissInsight reports whether the key existed", async () => {
    const ledger = await setup();
    await ledger.saveInsights([insight()]);
    expect(await ledger.dismissInsight("k1")).toBe(true);
    expect(await ledger.dismissInsight("nope")).toBe(false);
    expect(await ledger.insights()).toEqual([]);
  });
});

describe("net worth", () => {
  const point = (date: string, assetsCents: number, liabilitiesCents = 0) => ({
    date,
    assetsCents,
    liabilitiesCents,
  });

  it("sums sources per date, sorted ascending, within the range", async () => {
    const ledger = await setup();
    await ledger.replaceNetWorth("monarch", [
      point("2026-02-01", 200, -50),
      point("2026-01-01", 100, -20),
      point("2026-03-01", 900),
    ]);
    await ledger.replaceNetWorth("snaptrade", [point("2026-01-01", 10)]);
    expect(await ledger.netWorth("2026-01-01", "2026-02-28")).toEqual([
      point("2026-01-01", 110, -20),
      point("2026-02-01", 200, -50),
    ]);
  });

  it("replaces only that source's rows inside the points' date range", async () => {
    const ledger = await setup();
    await ledger.replaceNetWorth("monarch", [
      point("2026-01-01", 1),
      point("2026-02-01", 2),
      point("2026-03-01", 3),
    ]);
    await ledger.replaceNetWorth("snaptrade", [point("2026-02-01", 5)]);
    await ledger.replaceNetWorth("monarch", [point("2026-02-01", 20), point("2026-03-01", 30)]);
    expect(await ledger.netWorth("2026-01-01", "2026-12-31")).toEqual([
      point("2026-01-01", 1),
      point("2026-02-01", 25),
      point("2026-03-01", 30),
    ]);
  });

  it("does nothing for no points", async () => {
    const ledger = await setup();
    await ledger.replaceNetWorth("monarch", []);
    expect(await ledger.netWorth("2026-01-01", "2026-12-31")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  makeAccount,
  makeCategory,
  makeTransaction,
  makeNetWorthPoint as point,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);
  await ledger.upsertCategories([makeCategory()]);
  return { db, ledger };
};

const balance = (accountId: string, date: string, balanceCents: number) => ({
  accountId,
  date,
  balanceCents,
});

describe("netWorth from balances", () => {
  it("returns a point at the range ends and at every change, split by sign", async () => {
    const { ledger } = await setup();
    await ledger.recordBalances([
      balance("a1", "2026-01-05", 1_000),
      balance("a2", "2026-01-10", -300),
      balance("a1", "2026-01-20", 1_500),
      balance("a1", "2026-03-01", 9_999),
    ]);
    expect(await ledger.netWorth("2026-01-01", "2026-02-01")).toEqual([
      point("2026-01-05", 1_000),
      point("2026-01-10", 1_000, -300),
      point("2026-01-20", 1_500, -300),
      point("2026-02-01", 1_500, -300),
    ]);
  });

  it("carries a balance from before the range", async () => {
    const { ledger } = await setup();
    await ledger.recordBalances([balance("a1", "2025-06-01", 700)]);
    expect(await ledger.netWorth("2026-01-01", "2026-01-31")).toEqual([
      point("2026-01-01", 700),
      point("2026-01-31", 700),
    ]);
  });

  it("holds a disconnected account's last value so the line stays flat", async () => {
    const { ledger } = await setup();
    await ledger.recordBalances([
      balance("a1", "2026-01-01", 1_000),
      balance("a2", "2026-01-01", 500),
      balance("a2", "2026-01-02", 510),
      balance("a2", "2026-01-03", 520),
    ]);
    expect(await ledger.netWorth("2026-01-01", "2026-01-03")).toEqual([
      point("2026-01-01", 1_500),
      point("2026-01-02", 1_510),
      point("2026-01-03", 1_520),
    ]);
  });

  it("does not double count or leave a gap when an account is replaced", async () => {
    const { ledger } = await setup();
    await ledger.recordBalances([
      balance("a1", "2026-01-01", 1_000),
      balance("a1", "2026-01-09", 1_000),
      balance("a2", "2026-01-10", 1_000),
    ]);
    await ledger.closeAccounts(["a1"], "2026-01-10");
    expect(await ledger.netWorth("2026-01-08", "2026-01-12")).toEqual([
      point("2026-01-08", 1_000),
      point("2026-01-09", 1_000),
      point("2026-01-10", 1_000),
      point("2026-01-12", 1_000),
    ]);
  });

  it("ignores net_worth_history", async () => {
    const { ledger } = await setup();
    await ledger.replaceNetWorth("monarch", [point("2026-01-05", 9_999)]);
    expect(await ledger.netWorth("2026-01-01", "2026-01-31")).toEqual([]);
  });
});

describe("netWorth before history starts", () => {
  it("keeps the carried from point once from is inside the history", async () => {
    const { ledger } = await setup();
    await ledger.recordBalances([balance("a1", "2026-01-05", 1_000)]);
    expect(await ledger.netWorth("2026-01-07", "2026-01-09")).toEqual([
      point("2026-01-07", 1_000),
      point("2026-01-09", 1_000),
    ]);
  });
});

describe("account lifecycle", () => {
  it("closeAccounts sets closedOn", async () => {
    const { ledger } = await setup();
    await ledger.closeAccounts(["a1"], "2026-02-01");
    const { accounts } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(accounts.map((a) => a.closedOn)).toEqual(["2026-02-01", undefined]);
  });

  it("removeAccounts deletes the accounts and everything under them", async () => {
    const { db, ledger } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", accountId: "a1" }),
      makeTransaction({ id: "t2", accountId: "a2" }),
    ]);
    await ledger.setOverride("t1", { notes: "mine" });
    await ledger.replaceHoldings("a1", [
      { accountId: "a1", symbol: "ABC", quantity: 1, valueCents: 100, costBasisCents: null },
    ]);
    await ledger.recordBalances([balance("a1", "2026-01-01", 1), balance("a2", "2026-01-01", 2)]);
    await ledger.removeAccounts(["a1"]);
    const count = async (table: string) =>
      (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n;
    expect([
      await count("accounts"),
      await count("transactions"),
      await count("transaction_overrides"),
      await count("holdings"),
      await count("account_balances"),
    ]).toEqual([1, 1, 0, 0, 1]);
  });

  it("removeAccounts with no ids does nothing", async () => {
    const { ledger } = await setup();
    await ledger.removeAccounts([]);
    expect((await ledger.accounts()).length).toBe(2);
  });
});

describe("carryOverrides", () => {
  it("moves an override to the posted id only when it has none", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions(
      ["p1", "s1", "p2", "s2"].map((id) => makeTransaction({ id, notes: "synced" })),
    );
    await ledger.setOverride("p1", { notes: "from pending" });
    await ledger.setOverride("p2", { notes: "old pending" });
    await ledger.setOverride("s2", { notes: "posted edit" });
    await ledger.carryOverrides([
      { from: "p1", to: "s1" },
      { from: "p2", to: "s2" },
    ]);
    const notes = Object.fromEntries(
      (await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 })).map((t) => [
        t.id,
        t.notes,
      ]),
    );
    expect(notes).toEqual({
      p1: "synced",
      s1: "from pending",
      p2: "old pending",
      s2: "posted edit",
    });
  });
});

describe("category overrides", () => {
  it("flags rows whose category came from an override", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction({ id: "t1" }), makeTransaction({ id: "t2" })]);
    await ledger.setOverride("t1", { categoryId: "c2" });
    const rows = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(rows.find((t) => t.id === "t1")).toMatchObject({
      categoryId: "c2",
      categoryFromUser: true,
    });
    expect(rows.find((t) => t.id === "t2")?.categoryFromUser).toBeUndefined();
    const snap = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snap.transactions.find((t) => t.id === "t1")?.categoryFromUser).toBe(true);
  });

  it("clears a category with an explicit null and keeps it cleared across upserts", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction()]);
    await ledger.setOverride("t1", { categoryId: null });
    await ledger.upsertTransactions([makeTransaction({ categoryId: "c1" })]);
    const [row] = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(row).toMatchObject({ categoryId: null, categoryFromUser: true });
    await ledger.setOverride("t1", { notes: "x" });
    const [again] = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(again?.categoryId).toBeNull();
  });

  it("looks up one transaction with overrides and tells whether a category exists", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction()]);
    await ledger.setOverride("t1", { notes: "mine" });
    expect(await ledger.transactionById("t1")).toMatchObject({ id: "t1", notes: "mine" });
    expect(await ledger.transactionById("nope")).toBeNull();
    expect(await ledger.categoryExists("c1")).toBe(true);
    expect(await ledger.categoryExists("nope")).toBe(false);
  });
});

describe("transactions paging", () => {
  it("skips rows with offset", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions(
      ["t1", "t2", "t3"].map((id, i) => makeTransaction({ id, date: `2026-01-0${i + 1}` })),
    );
    const page = await ledger.transactions({
      from: "2026-01-01",
      to: "2026-01-31",
      limit: 1,
      offset: 1,
    });
    expect(page.map((t) => t.id)).toEqual(["t2"]);
  });
});

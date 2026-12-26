import {
  type BudgetLine,
  backfillBankRows,
  type Holding,
  splitTransaction,
  updateTransactions,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  makeAccount as account,
  makeCategory as category,
  makeInsight as insight,
  makeRule,
  makeStream,
  makeNetWorthPoint as point,
  makeTransaction as txn,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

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

describe("search with a pasted text", () => {
  const pasted = `Payment to Zoë Ångström 100%_off Conf# ${"9ZQ4".repeat(30)}`.slice(0, 120);
  const found = async (text: string) => {
    const ledger = await setup();
    await ledger.upsertTransactions([
      txn({ id: "exact", merchant: pasted }),
      txn({ id: "upper", merchant: pasted.replace(/[a-z]/g, (c) => c.toUpperCase()) }),
      txn({ id: "near", merchant: pasted.replace("%_", "xy") }),
    ]);
    const month = { from: "2026-01-01", to: "2026-12-31", limit: 100 };
    return (await ledger.transactions({ ...month, text })).map((t) => t.id).sort();
  };

  it("finds 120 characters with signs and letters outside ASCII", async () => {
    expect(pasted).toHaveLength(120);
    expect(await found(pasted)).toEqual(["exact", "upper"]);
    expect(await found("100%_off")).toEqual(["exact", "upper"]);
  });

  it("matches the same on both sides of the length D1 allows in a pattern", async () => {
    for (const length of [46, 47, 48, 49, 50, 51])
      expect(await found(pasted.slice(0, length))).toEqual(["exact", "upper"]);
  });

  it("folds case for every letter", async () => {
    expect(await found("PAYMENT TO ZOë")).toEqual(["exact", "near", "upper"]);
    expect(await found("zoË")).toEqual(["exact", "near", "upper"]);
  });
});

describe("search in the bank's text", () => {
  const month = { from: "2026-01-01", to: "2026-12-31", limit: 100 };
  const long = `Zelle payment to Zoë Ångström 100%_off Conf# ${"9ZQ4".repeat(30)}`.slice(0, 120);
  const bank = async (rawDescription: string) => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ merchant: "Zelle", rawDescription })]);
    return async (text: string, extra = {}) =>
      (await ledger.transactions({ ...month, ...extra, text })).length;
  };

  it("finds a row by the start of a word only the bank wrote", async () => {
    const found = await bank("Zelle payment to Riley Example");
    expect(await found("riley example")).toBe(1);
    expect(await found("iley example")).toBe(0);
    expect(await found("riley example", { bankText: false })).toBe(0);
  });

  it("finds a pasted bank line longer than a pattern may be", async () => {
    const found = await bank(long);
    expect(await found(long)).toBe(1);
    expect(await found(long.slice(1))).toBe(0);
    expect(await found(long.replace("%_", "xy"))).toBe(0);
  });

  it("leaves the bank's text out of an amount search", async () => {
    const found = await bank("SHOP CONF 4250991");
    expect(await found("42")).toBe(0);
  });
});

describe("transactions", () => {
  it("keeps the provider category", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ providerCategory: "FOOD_AND_DRINK_GROCERIES" })]);
    const [t] = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 100 });
    expect(t?.providerCategory).toBe("FOOD_AND_DRINK_GROCERIES");
  });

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

describe("hand-set transaction fields", () => {
  const month = { from: "2026-01-01", to: "2026-02-28", limit: 10 };

  it("show the user's merchant and date, and keep them through sync and redate", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ merchant: "SQ CORNER CAFE", date: "2026-01-15" })]);
    await ledger.run(updateTransactions, {
      ids: ["t1"],
      set: { merchant: "Corner Cafe", date: "2026-02-02" },
    });
    await ledger.upsertTransactions([txn({ merchant: "SQ *CORNER", date: "2026-01-16" })]);
    await ledger.run(backfillBankRows, { item_id: "i1", rows: [{ id: "t1", date: "2026-01-14" }] });
    const shown = { merchant: "Corner Cafe", date: "2026-02-02" };
    expect((await ledger.transactions(month))[0]).toMatchObject(shown);
    expect(await ledger.transactions({ ...month, to: "2026-01-31" })).toEqual([]);
    expect(await ledger.transactions({ ...month, text: "corner cafe" })).toHaveLength(1);
    expect((await ledger.snapshot("2026-02-01", "2026-02-28")).transactions[0]).toMatchObject(
      shown,
    );
  });

  it("keep rules on the bank merchant after a rename", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ merchant: "SQ CORNER CAFE", categoryId: null })]);
    await ledger.run(updateTransactions, { ids: ["t1"], set: { merchant: "Corner Cafe" } });
    await ledger.createRule(
      makeRule({
        criteria: { merchant: { op: "eq", value: "SQ CORNER CAFE" } },
        actions: { setCategoryId: "c2" },
      }),
    );
    await ledger.applyRuleToExisting(null, "2026-02-28");
    expect((await ledger.transactions(month))[0]).toMatchObject({
      merchant: "Corner Cafe",
      sourceMerchant: "SQ CORNER CAFE",
      categoryId: "c2",
    });
    expect(await ledger.transactions({ ...month, text: "sq corner" })).toHaveLength(1);
  });

  it("send the source merchant only for a renamed row", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn(), txn({ id: "t2" })]);
    await ledger.run(updateTransactions, { ids: ["t2"], set: { notes: "x" } });
    const rows = await ledger.transactions(month);
    expect(rows.every((t) => !("sourceMerchant" in t))).toBe(true);
  });

  it("undo restores the bank merchant", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ merchant: "SQ CORNER CAFE" })]);
    const outcome = await ledger.run(updateTransactions, {
      ids: ["t1"],
      set: { merchant: "Corner Cafe" },
    });
    if (!outcome.ok) throw new Error(outcome.message);
    await ledger.undoChange(outcome.plan.changeId ?? "", false);
    expect((await ledger.transactions(month))[0]?.merchant).toBe("SQ CORNER CAFE");
  });
});

describe("split transactions", () => {
  const month = { from: "2026-01-01", to: "2026-01-31", limit: 10 };
  const lines = [{ category_id: "c1", amount_cents: -1_000 }, { category_id: "c2" }];

  it("read with their lines", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([txn({ amountCents: -5_000 })]);
    await ledger.run(splitTransaction, { id: "t1", account: "a1", lines });
    const shown = [
      { categoryId: "c1", amountCents: -1_000 },
      { categoryId: "c2", amountCents: -4_000 },
    ];
    expect((await ledger.transactions(month))[0]?.splits).toEqual(shown);
    expect((await ledger.snapshot("2026-01-01", "2026-01-31")).transactions[0]?.splits).toEqual(
      shown,
    );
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

  it("replaceRecurring and replaceRules replace by source", async () => {
    const ledger = await setup();
    const stream = (id: string) => makeStream({ id });
    const rule = (id: string) => makeRule({ id });
    await ledger.replaceRecurring("monarch", [stream("r1"), stream("r2")]);
    await ledger.replaceRecurring("plaid", [stream("r3")]);
    await ledger.replaceRecurring("monarch", [stream("r4")]);
    await ledger.replaceRules("monarch", [rule("u1")]);
    await ledger.replaceRules("monarch", [rule("u2")]);
    const snap = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snap.recurring.map((r) => r.id).sort()).toEqual(["r3", "r4"]);
    expect(snap.recurring.find((r) => r.id === "r4")).toEqual({
      ...stream("r4"),
      source: "monarch",
    });
    expect(snap.rules).toEqual([rule("u2")]);
  });
});

describe("archived SnapTrade rows", () => {
  it("loads the ledger and leaves out accounts and holdings with source snaptrade", async () => {
    const db = testD1();
    const ledger = d1Ledger(db);
    await ledger.upsertAccounts([account()]);
    await db
      .prepare(
        "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('old', 'snaptrade', 'x', 'Old', 'Broker', 'investment', '', 5, '2026-01-01')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO holdings (account_id, symbol, quantity, value_cents) VALUES ('old', 'AAA', 1, 1)",
      )
      .run();
    const snap = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snap.accounts.map((a) => a.id)).toEqual(["a1"]);
    expect(snap.holdings).toEqual([]);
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
    expect(await ledger.lastSync("plaid")).toBeNull();
  });

  it("omits error when the run succeeded", async () => {
    const ledger = await setup();
    const result = {
      source: "plaid" as const,
      startedAt: "s",
      finishedAt: "f",
      ok: true,
      counts: {},
    };
    await ledger.recordSync(result);
    expect(await ledger.lastSync("plaid")).toEqual(result);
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

describe("replaceNetWorth", () => {
  it("replaces one source's rows inside the points' date range", async () => {
    const db = testD1();
    const ledger = d1Ledger(db);
    await ledger.replaceNetWorth("monarch", [point("2026-01-01", 1), point("2026-02-01", 2)]);
    await ledger.replaceNetWorth("plaid", [point("2026-02-01", 5)]);
    await ledger.replaceNetWorth("monarch", [point("2026-02-01", 20)]);
    const rows = await db
      .prepare("SELECT source, date, assets_cents FROM net_worth_history ORDER BY source, date")
      .all();
    expect(rows.results).toEqual([
      { source: "monarch", date: "2026-01-01", assets_cents: 1 },
      { source: "monarch", date: "2026-02-01", assets_cents: 20 },
      { source: "plaid", date: "2026-02-01", assets_cents: 5 },
    ]);
  });
});

describe("balances", () => {
  it("records one balance per account per day, last write wins", async () => {
    const db = testD1();
    const ledger = d1Ledger(db);
    await ledger.recordBalances([
      { accountId: "a1", date: "2030-01-01", balanceCents: 100 },
      { accountId: "a1", date: "2030-01-01", balanceCents: 150 },
      { accountId: "a2", date: "2030-01-01", balanceCents: -50 },
    ]);
    const rows = await db
      .prepare("SELECT account_id, balance_cents FROM account_balances ORDER BY account_id")
      .all();
    expect(rows.results).toEqual([
      { account_id: "a1", balance_cents: 150 },
      { account_id: "a2", balance_cents: -50 },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import type { Account, Holding, Transaction } from "../domain.ts";
import { account, tx } from "../insights/testkit.ts";
import { accountHoldings, accountRowIds, accountTransactions } from "./account-rows.ts";

const card = (id: string, more: Partial<Account> = {}): Account =>
  account({
    id,
    source: "plaid",
    name: "Sample Card",
    institution: "Sample Bank",
    type: "credit",
    mask: "1234",
    ...more,
  });

const imported = card("imp", { source: "monarch", closedOn: "2030-03-01", replacedById: "bank" });

const row = (id: string, accountId: string, date: string, more: Partial<Transaction> = {}) =>
  tx({ id, accountId, date, amountCents: -500, merchant: "Sample Cafe", ...more });

const ids = (rows: Transaction[]): string[] => rows.map((r) => r.id);

describe("accountTransactions", () => {
  it("lists one account's rows newest first and keeps the given order within a day", () => {
    const snapshot = {
      accounts: [card("a"), card("b", { name: "Other", mask: "9999" })],
      transactions: [
        row("old", "a", "2030-01-02"),
        row("first", "a", "2030-01-05"),
        row("elsewhere", "b", "2030-01-06"),
        row("second", "a", "2030-01-05"),
      ],
    };
    expect(ids(accountTransactions(snapshot, "a"))).toEqual(["first", "second", "old"]);
  });

  it("keeps the same amount twice in a day", () => {
    const snapshot = {
      accounts: [card("a")],
      transactions: [row("one", "a", "2030-01-05"), row("two", "a", "2030-01-05")],
    };
    expect(ids(accountTransactions(snapshot, "a"))).toEqual(["one", "two"]);
  });

  it("drops a pending row once its posted row is in the list", () => {
    const snapshot = {
      accounts: [card("a")],
      transactions: [
        row("posted", "a", "2030-01-06"),
        row("pending", "a", "2030-01-05", { pending: true }),
        row("waiting", "a", "2030-01-09", { pending: true }),
      ],
    };
    expect(ids(accountTransactions(snapshot, "a"))).toEqual(["waiting", "posted"]);
  });

  it("does not merge a second account with the same last four digits", () => {
    const snapshot = {
      accounts: [card("a"), card("b", { name: "Sample Travel" })],
      transactions: [row("mine", "a", "2030-01-05"), row("theirs", "b", "2030-01-05")],
    };
    expect(ids(accountTransactions(snapshot, "a"))).toEqual(["mine"]);
  });

  it("shows a bank account's rows once after it replaces an imported one", () => {
    const snapshot = {
      accounts: [imported, card("bank")],
      transactions: [
        row("monarch:moved", "bank", "2030-02-01"),
        row("plaid:new", "bank", "2030-03-02"),
        row("monarch:left", "imp", "2030-01-01"),
      ],
    };
    const expected = ["plaid:new", "monarch:moved", "monarch:left"];
    expect(ids(accountTransactions(snapshot, "bank"))).toEqual(expected);
    expect(ids(accountTransactions(snapshot, "imp"))).toEqual(expected);
    expect(accountRowIds(snapshot, "imp")).toEqual(["bank", "imp"]);
  });

  it("follows a replaced import that has another name", () => {
    const snapshot = {
      accounts: [{ ...imported, name: "Old Visa" }, card("bank")],
      transactions: [
        row("new", "bank", "2030-03-02"),
        row("left", "imp", "2030-01-01", { amountCents: -700 }),
      ],
    };
    expect(ids(accountTransactions(snapshot, "bank"))).toEqual(["new", "left"]);
    expect(accountRowIds(snapshot, "bank")).toEqual(["bank", "imp"]);
  });

  it("does not mix two banks whose cards share a name and last four digits", () => {
    const snapshot = {
      accounts: [card("a"), card("b", { institution: "Other Bank" })],
      transactions: [row("mine", "a", "2030-01-05"), row("theirs", "b", "2030-01-05")],
    };
    expect(ids(accountTransactions(snapshot, "a"))).toEqual(["mine"]);
    expect(accountRowIds(snapshot, "b")).toEqual(["b"]);
  });

  it("merges a Monarch and Plaid copy of one account", () => {
    const snapshot = {
      accounts: [card("m", { source: "monarch" }), card("p")],
      transactions: [row("one", "m", "2030-01-05"), row("two", "p", "2030-01-06")],
    };
    expect(ids(accountTransactions(snapshot, "p"))).toEqual(["two", "one"]);
    expect(accountRowIds(snapshot, "p")).toEqual(["m", "p"]);
  });

  it("is empty for an account with no rows and for an unknown id", () => {
    const snapshot = { accounts: [card("a")], transactions: [] };
    expect(accountTransactions(snapshot, "a")).toEqual([]);
    expect(accountTransactions(snapshot, "nope")).toEqual([]);
  });
});

const held = (accountId: string, symbol: string, valueCents: number): Holding => ({
  accountId,
  symbol,
  quantity: 1,
  valueCents,
  costBasisCents: null,
});

describe("accountHoldings", () => {
  it("lists one account's holdings, largest value first, then by symbol", () => {
    const holdings = [
      held("a", "BBB", 100),
      held("a", "CCC", 900),
      held("b", "DDD", 5_000),
      held("a", "AAA", 100),
    ];
    expect(accountHoldings({ holdings }, "a").map((h) => h.symbol)).toEqual(["CCC", "AAA", "BBB"]);
    expect(holdings.map((h) => h.symbol)).toEqual(["BBB", "CCC", "DDD", "AAA"]);
  });

  it("is empty for an account with none", () => {
    expect(accountHoldings({ holdings: [] }, "a")).toEqual([]);
  });

  it("gives the demo brokerage three holdings that add up to its balance", () => {
    const snapshot = demoSnapshot();
    const mine = accountHoldings(snapshot, "brokerage");
    expect(mine).toHaveLength(3);
    const balance = snapshot.accounts.find((a) => a.id === "brokerage")?.balanceCents;
    expect(mine.reduce((sum, h) => sum + h.valueCents, 0)).toBe(balance);
    expect(accountTransactions(snapshot, "brokerage")).toEqual([]);
  });
});

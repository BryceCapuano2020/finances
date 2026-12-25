import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import type { Account, Holding, Transaction } from "../domain.ts";
import { account, tx, withSnapshot } from "../insights/testkit.ts";
import {
  accountHoldings,
  accountLead,
  accountRowIds,
  accountTransactions as listedForAccount,
} from "./account-rows.ts";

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

const accountTransactions = (
  rows: { accounts: Account[]; transactions: Transaction[] },
  id: string,
) => listedForAccount(withSnapshot(rows), id);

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

  it("gives the same rows from every account in a chain of two replacements", () => {
    const closed = (id: string, more: Partial<Account>): Account =>
      card(id, { closedOn: "2030-03-01", ...more });
    const snapshot = {
      accounts: [
        closed("a", { source: "monarch", name: "First Card", replacedById: "b" }),
        closed("b", { name: "Second Card", replacedById: "c" }),
        card("c", { name: "Third Card" }),
      ],
      transactions: [
        row("one", "a", "2030-01-05"),
        row("two", "b", "2030-02-05"),
        row("three", "c", "2030-04-05"),
      ],
    };
    for (const id of ["a", "b", "c"]) {
      expect(accountRowIds(snapshot, id)).toEqual(["a", "b", "c"]);
      expect(ids(accountTransactions(snapshot, id))).toEqual(["three", "two", "one"]);
    }
  });

  it("finds an older import when the copies that replaced it have no rows", () => {
    const old = card("old", {
      source: "monarch",
      name: "Older Card",
      closedOn: "2030-03-01",
      replacedById: "m",
    });
    const snapshot = {
      accounts: [old, card("m", { source: "monarch" }), card("p")],
      transactions: [row("left", "old", "2030-01-05")],
    };
    for (const id of ["old", "m", "p"])
      expect(accountRowIds(snapshot, id)).toEqual(["m", "old", "p"]);
  });

  it("finds a copy of an account in the middle of a chain", () => {
    const closed = { closedOn: "2030-03-01" };
    const snapshot = {
      accounts: [
        card("a", { ...closed, source: "monarch", name: "First Card", replacedById: "b" }),
        card("b", { ...closed, name: "Second Card", replacedById: "c" }),
        card("b2", { source: "monarch", name: "Second Card" }),
        card("c", { name: "Third Card" }),
      ],
      transactions: [row("copy", "b2", "2030-02-05")],
    };
    for (const id of ["a", "b", "b2", "c"])
      expect(accountRowIds(snapshot, id)).toEqual(["a", "b", "b2", "c"]);
  });

  it("ends on accounts that replace each other", () => {
    const snapshot = {
      accounts: [
        card("m", { source: "monarch", closedOn: "2030-06-01", replacedById: "p" }),
        card("p", { closedOn: "2030-03-01" }),
      ],
      transactions: [],
    };
    for (const id of ["m", "p"]) expect(accountRowIds(snapshot, id)).toEqual(["m", "p"]);
  });

  it("does not join two banks through a copy whose bank name fits both", () => {
    const snapshot = {
      accounts: [
        card("a"),
        card("b", { institution: "Other Bank" }),
        card("m", { source: "monarch", institution: "The Bank" }),
      ],
      transactions: [],
    };
    for (const id of ["a", "b", "m"]) expect(accountRowIds(snapshot, id)).toEqual([id]);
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

describe("accountLead", () => {
  const closed = (id: string, replacedById: string): Account =>
    card(id, { name: id, closedOn: "2030-03-01", replacedById });

  it.each(["a", "b", "c"])("ends at the live account from %s", (from) => {
    const accounts = [closed("a", "b"), closed("b", "c"), card("c")];
    expect(accountLead(accounts, from)).toBe("c");
  });

  it("stops in a loop and before an account that is gone", () => {
    expect(accountLead([closed("a", "b"), closed("b", "a")], "a")).toBe("b");
    expect(accountLead([closed("a", "missing")], "a")).toBe("a");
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
    const accounts = [{ id: "a", balanceCents: 1_200 }];
    expect(accountHoldings({ holdings, accounts }, "a").map((h) => h.symbol)).toEqual([
      "CCC",
      "AAA",
      "BBB",
      null,
    ]);
    expect(holdings.map((h) => h.symbol)).toEqual(["BBB", "CCC", "DDD", "AAA"]);
  });

  it("is empty for an account with none", () => {
    expect(accountHoldings({ holdings: [], accounts: [] }, "a")).toEqual([]);
  });

  it("gives the demo brokerage three holdings that add up to its balance", () => {
    const snapshot = demoSnapshot();
    const mine = accountHoldings(snapshot, "brokerage");
    expect(mine).toHaveLength(3);
    const balance = snapshot.accounts.find((a) => a.id === "brokerage")?.balanceCents;
    expect(mine.reduce((sum, h) => sum + (h.valueCents ?? 0), 0)).toBe(balance);
    expect(accountTransactions(snapshot, "brokerage")).toEqual([]);
  });
});

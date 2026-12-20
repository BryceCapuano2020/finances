import { describe, expect, it } from "vitest";
import { account, tx } from "../insights/testkit.ts";
import { accountFilterIds, accountFilterOptions } from "./accounts.ts";

const monarch = account({
  id: "m1",
  source: "monarch",
  name: "Checking (...1234)",
  institution: "Sample Bank",
  mask: "1234",
});
const plaid = account({
  id: "p1",
  source: "plaid",
  name: "CHECKING 1234",
  institution: "Sample Bank",
  mask: "1234",
});
const savings = account({
  id: "s1",
  name: "Savings",
  institution: "Sample Bank",
  type: "cash",
  mask: "9999",
});
const empty = account({ id: "e1", name: "Dormant", institution: "Other Bank" });
const snapshot = {
  accounts: [monarch, plaid, savings, empty],
  transactions: [
    tx({ id: "t1", accountId: "m1" }),
    tx({ id: "t2", accountId: "p1" }),
    tx({ id: "t3", accountId: "s1" }),
  ],
};

describe("accountFilterOptions", () => {
  it("lists accounts with transactions and merges a Monarch and Plaid copy", () => {
    const options = accountFilterOptions(snapshot);
    expect(options).toHaveLength(2);
    expect(options.map((o) => o.name)).not.toContain("Dormant");
  });

  it("lists an account with no transactions when the caller names it", () => {
    const options = accountFilterOptions(snapshot, ["e1"]);
    expect(options.map((o) => o.name)).toContain("Dormant");
    expect(options.find((o) => o.name === "Dormant")?.accountIds).toEqual(["e1"]);
  });

  it("maps a listed account to every account id it covers", () => {
    const options = accountFilterOptions(snapshot);
    const merged = options.find((o) => o.accountIds.length === 2);
    expect([...(merged?.accountIds ?? [])].sort()).toEqual(["m1", "p1"]);
    expect(accountFilterIds(options, merged?.id ?? "")).toEqual(merged?.accountIds);
    expect(accountFilterIds(options, "p1")).toEqual(merged?.accountIds);
  });

  it("returns the id itself for an unknown account", () => {
    expect(accountFilterIds([], "zz")).toEqual(["zz"]);
  });
});

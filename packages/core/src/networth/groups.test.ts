import { describe, expect, it } from "vitest";
import { account } from "../insights/testkit.ts";
import { groupAccounts, isDebt } from "./groups.ts";

const sum = (list: { balanceCents: number }[]) => list.reduce((s, a) => s + a.balanceCents, 0);

describe("isDebt", () => {
  it("treats credit and loan as debts and the rest as assets", () => {
    expect(isDebt(account({ id: "a", type: "credit" }))).toBe(true);
    expect(isDebt(account({ id: "a", type: "loan" }))).toBe(true);
    expect(isDebt(account({ id: "a", type: "cash" }))).toBe(false);
    expect(isDebt(account({ id: "a", type: "investment" }))).toBe(false);
    expect(isDebt(account({ id: "a", type: "other" }))).toBe(false);
  });
});

describe("groupAccounts", () => {
  const accounts = [
    account({ id: "card-credit", type: "credit", balanceCents: 5_000 }),
    account({ id: "card-owed", type: "credit", balanceCents: -20_000 }),
    account({ id: "loan", type: "loan", balanceCents: -90_000 }),
    account({ id: "overdrawn", type: "cash", balanceCents: -3_000 }),
    account({ id: "checking", type: "cash", balanceCents: 40_000 }),
    account({ id: "brokerage", type: "investment", balanceCents: 120_000 }),
  ];

  it("keeps a credit-balance card under debts", () => {
    expect(groupAccounts(accounts).debts.map((a) => a.id)).toContain("card-credit");
  });

  it("keeps an overdrawn checking account under assets", () => {
    expect(groupAccounts(accounts).assets.map((a) => a.id)).toContain("overdrawn");
  });

  it("sorts assets by value and debts by absolute value, largest first", () => {
    const { assets, debts } = groupAccounts(accounts);
    expect(assets.map((a) => a.id)).toEqual(["brokerage", "checking", "overdrawn"]);
    expect(debts.map((a) => a.id)).toEqual(["loan", "card-owed", "card-credit"]);
  });

  it("does not change the total", () => {
    const { assets, debts } = groupAccounts(accounts);
    expect(sum(assets) + sum(debts)).toBe(sum(accounts));
  });
});

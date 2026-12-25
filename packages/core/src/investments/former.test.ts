import { describe, expect, it } from "vitest";
import type { Account, DatedBalance } from "../domain.ts";
import { wholesSeen } from "./former.ts";
import type { InvestmentInput } from "./performance.ts";
import { onlyAccount, portfolioReturns } from "./portfolio-returns.ts";

const account = (id: string): Account => ({
  id,
  source: "plaid",
  externalId: id,
  institution: "Bank",
  subtype: "ira",
  name: id,
  type: "investment",
  balanceCents: 300_000,
  updatedAt: "2030-11-20T12:00:00Z",
});

const held = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});

const input: InvestmentInput = {
  accounts: [account("kept"), { ...account("part"), partOf: "whole", partOn: "2030-11-01" }],
  balances: [
    held("kept", "2030-10-01", 300_000),
    held("part", "2030-11-01", 300_000),
    held("part", "2030-11-20", 300_000),
  ],
  flows: [],
  prices: [],
  former: [{ ...account("whole"), source: "monarch", closedOn: "2030-11-01" }],
  formerBalances: [held("whole", "2030-10-01", 1_000_000)],
};

describe("onlyAccount", () => {
  it.each(["kept", "part"])("totals %s without the replaced account", (id) => {
    const one = onlyAccount(input, id);
    expect(portfolioReturns(one, "2030-10-01", "2030-11-20").portfolio).toMatchObject({
      startValueCents: 300_000,
      valueCents: 300_000,
      valueChangeCents: 0,
    });
  });
});

describe("the replaced accounts whose history counts", () => {
  const links = [
    { id: "a", whole: "old" },
    { id: "b", whole: "old" },
  ];

  it("counts one only when every account that took it over is seen", () => {
    expect([...wholesSeen(links, ["a", "b", "other"])]).toEqual(["old"]);
    expect([...wholesSeen(links, ["a", "old"])]).toEqual([]);
  });
});

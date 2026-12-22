import { describe, expect, it } from "vitest";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-10";
const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents: 700_000,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...over,
});
const at = (accountId: string, date: string): DatedBalance => ({
  accountId,
  date,
  balanceCents: 700_000,
});
const change = (accounts: Account[], balances: DatedBalance[], backfill: boolean) =>
  netWorthView(
    netWorthSeries({ accounts, balances, transactions: [] }, "2030-11-01", TODAY, {
      backfill,
      liveEnd: true,
      perAccount: true,
    }),
    accounts,
    TODAY,
    "ALL",
    { whole: false },
  ).changeCents;

const switched = [at("first", "2030-11-01"), at("again", "2030-11-20")];
const closed = { closedOn: "2030-11-20" };

describe("net worth change when an account is linked again", () => {
  it.each([false, true])("is 0 with accounts before they connected set to %s", (backfill) => {
    const accounts = [
      account("first", { ...closed, mask: "1002" }),
      account("again", { mask: "1002" }),
    ];
    expect(change(accounts, switched, backfill)).toBe(0);
  });

  it("is 0 for a pair the owner linked, whatever their numbers and names say", () => {
    const accounts = [
      account("first", { ...closed, source: "monarch", institution: "EB", replacedById: "again" }),
      account("again", { mask: "1002" }),
    ];
    expect(change(accounts, switched, false)).toBe(0);
  });

  it("counts the drop when an unrelated account without a number joins", () => {
    const accounts = [account("first", closed), account("again")];
    expect(change(accounts, switched, false)).toBe(-700_000);
  });
});

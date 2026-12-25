import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import { balanceSeries } from "./accountData.ts";

const account: Account = {
  id: "a1",
  source: "plaid",
  externalId: "e1",
  name: "Checking",
  institution: "Bank",
  type: "cash",
  subtype: "",
  balanceCents: 500,
  updatedAt: "2030-12-06T06:00:00Z",
};
const rows = ["2030-12-01", "2030-12-02", "2030-12-04"].map((date, i) => ({
  accountId: "a1",
  date,
  balanceCents: i + 1,
}));
const days = { from: "2030-11-30", to: "2030-12-07", checkedOn: "2030-12-06" };

describe("balanceSeries by day", () => {
  it("holds one slot per day, empty where there is no balance", () => {
    expect(balanceSeries(rows, account, undefined, days)).toEqual([
      null,
      1,
      2,
      null,
      3,
      null,
      500,
      null,
    ]);
  });

  it("puts what is left of a replaced account on today, not on its last update", () => {
    const left = { ...account, rest: { ofCents: 900, since: "2030-12-04" } };
    const series = balanceSeries(rows, left, undefined, days);
    expect(series.slice(-2)).toEqual([null, 500]);
  });

  it("is empty below three real balances", () => {
    expect(balanceSeries(rows.slice(0, 2), account, undefined, days)).toEqual([]);
  });
});

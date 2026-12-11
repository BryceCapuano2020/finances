import type { Account, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { netWorth, netWorthSeries, rangeDays } from "./networth.ts";

const acct = (id: string, balanceCents: number): Account => ({
  id,
  source: "manual",
  externalId: id,
  name: id,
  institution: "x",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: "2030-12-10T00:00:00Z",
});
const tx = (date: string, amountCents: number, accountId = "a"): Transaction => ({
  id: `${date}${amountCents}`,
  accountId,
  date,
  amountCents,
  merchant: "m",
  rawDescription: "m",
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
});

describe("netWorth", () => {
  it("sums signed balances", () => {
    expect(netWorth([acct("a", 1000), acct("b", -400)])).toBe(600);
  });
});

describe("netWorthSeries", () => {
  const accounts = [acct("a", 10000)];
  const txs = [tx("2030-12-10", -500), tx("2030-12-08", 2000), tx("2030-12-08", -100, "zzz")];
  const series = netWorthSeries(accounts, txs, "2030-12-10", 3);
  it("walks balances back through transactions", () => {
    expect(series.map((p) => p.cents)).toEqual([8500, 10500, 10500, 10000]);
  });
  it("returns one point per day ending today", () => {
    expect(series.map((p) => p.date)).toEqual([
      "2030-12-07",
      "2030-12-08",
      "2030-12-09",
      "2030-12-10",
    ]);
  });
});

describe("rangeDays", () => {
  it("maps ranges", () => {
    expect(rangeDays("1M")).toBe(30);
    expect(rangeDays("3M")).toBe(90);
    expect(rangeDays("1Y")).toBe(365);
    expect(rangeDays("ALL")).toBe(365);
  });
});

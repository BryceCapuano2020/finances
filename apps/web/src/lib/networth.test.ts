import type { Account, NetWorthPoint } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  changeOver,
  currentNetWorth,
  lastDays,
  netWorth,
  netWorthSeries,
  periodChange,
  rangeSeries,
  staleAccounts,
} from "./networth.ts";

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
const pt = (date: string, assetsCents: number, liabilitiesCents: number): NetWorthPoint => ({
  date,
  assetsCents,
  liabilitiesCents,
});

describe("netWorth", () => {
  it("sums signed balances", () => {
    expect(netWorth([acct("a", 1000), acct("b", -400)])).toBe(600);
  });
});

describe("netWorthSeries", () => {
  it("is assets minus liabilities per point", () => {
    expect(
      netWorthSeries(
        [pt("2030-12-09", 1000, -300), pt("2030-12-10", 1200, -300)],
        [],
        "2030-12-10",
      ),
    ).toEqual([
      { date: "2030-12-09", cents: 700 },
      { date: "2030-12-10", cents: 900 },
    ]);
  });
  it("falls back to current balances as one point", () => {
    expect(netWorthSeries([], [acct("a", 1000), acct("b", -400)], "2030-12-10")).toEqual([
      { date: "2030-12-10", cents: 600 },
    ]);
  });
});

describe("lastDays and changeOver", () => {
  const series = [
    { date: "2030-11-01", cents: 100 },
    { date: "2030-11-10", cents: 200 },
    { date: "2030-12-10", cents: 500 },
  ];
  it("keeps points inside the window", () => {
    expect(lastDays(series, "2030-12-10", 30).map((p) => p.date)).toEqual([
      "2030-11-10",
      "2030-12-10",
    ]);
  });
  it("measures change across the window", () => {
    expect(changeOver(series, "2030-12-10", 30)).toBe(300);
    expect(changeOver([{ date: "2030-12-10", cents: 5 }], "2030-12-10", 30)).toBe(0);
    expect(changeOver([], "2030-12-10", 30)).toBe(0);
  });
});

describe("rangeSeries", () => {
  const series = [
    { date: "2029-06-01", cents: 1 },
    { date: "2030-06-10", cents: 2 },
    { date: "2030-09-10", cents: 3 },
    { date: "2030-11-10", cents: 4 },
    { date: "2030-12-10", cents: 5 },
  ];
  const dates = (r: Parameters<typeof rangeSeries>[1]) =>
    rangeSeries(series, r, "2030-12-10").map((p) => p.date);
  it("windows 1M, 3M and 6M by days", () => {
    expect(dates("1M")).toEqual(["2030-11-10", "2030-12-10"]);
    expect(dates("3M")).toEqual(["2030-11-10", "2030-12-10"]);
    expect(dates("6M")).toEqual(["2030-09-10", "2030-11-10", "2030-12-10"]);
  });
  it("starts YTD on January 1", () => {
    expect(dates("YTD")).toEqual(["2030-06-10", "2030-09-10", "2030-11-10", "2030-12-10"]);
  });
  it("windows 1Y by a year", () => {
    expect(dates("1Y")).toEqual(["2030-06-10", "2030-09-10", "2030-11-10", "2030-12-10"]);
  });
  it("returns everything for ALL", () => {
    expect(dates("ALL").length).toBe(5);
  });
});

describe("periodChange", () => {
  it("is last minus first, zero when short", () => {
    expect(
      periodChange([
        { date: "a", cents: 100 },
        { date: "b", cents: 350 },
      ]),
    ).toBe(250);
    expect(periodChange([{ date: "a", cents: 100 }])).toBe(0);
    expect(periodChange([])).toBe(0);
  });
});

describe("staleAccounts", () => {
  const at = (id: string, updatedAt: string, closedOn?: string): Account => ({
    ...acct(id, 0),
    updatedAt,
    ...(closedOn && { closedOn }),
  });
  it("lists open accounts last updated more than 3 days ago", () => {
    const list = [
      at("fresh", "2030-12-09T10:00:00Z"),
      at("edge", "2030-12-07T10:00:00Z"),
      at("old", "2030-12-01T10:00:00Z"),
      at("closed", "2030-11-01T10:00:00Z", "2030-11-02"),
    ];
    expect(staleAccounts(list, "2030-12-10").map((a) => a.id)).toEqual(["old"]);
  });
});

describe("currentNetWorth", () => {
  const accounts: Account[] = [
    { ...acct("checking", 500000), type: "cash" },
    { ...acct("brokerage", 3000000), type: "investment" },
    { ...acct("card", -200000), type: "credit" },
    { ...acct("loan", -800000), type: "loan" },
  ];
  it("sums every account type without negating liabilities again", () => {
    expect(currentNetWorth([], accounts, "2030-12-10")).toBe(2500000);
  });
  it("is the latest point when the series has data", () => {
    expect(
      currentNetWorth(
        [pt("2030-12-09", 3000000, -400000), pt("2030-12-10", 3500000, -1000000)],
        accounts,
        "2030-12-10",
      ),
    ).toBe(2500000);
  });
  it("uses the last point even when balances differ", () => {
    expect(currentNetWorth([pt("2030-12-10", 100, -40)], accounts, "2030-12-10")).toBe(60);
  });
});

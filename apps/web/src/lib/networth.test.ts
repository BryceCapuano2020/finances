import type { Account, NetWorthPoint } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  changeOver,
  currentNetWorth,
  lastDays,
  netWorth,
  netWorthSeries,
  rangeDays,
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

describe("rangeDays", () => {
  it("maps ranges", () => {
    expect(rangeDays("1M")).toBe(30);
    expect(rangeDays("3M")).toBe(90);
    expect(rangeDays("1Y")).toBe(365);
    expect(rangeDays("ALL")).toBe(365);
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
    expect(currentNetWorth([], accounts)).toBe(2500000);
  });
  it("is the latest point when the series has data", () => {
    expect(
      currentNetWorth(
        [pt("2030-12-09", 3000000, -400000), pt("2030-12-10", 3500000, -1000000)],
        accounts,
      ),
    ).toBe(2500000);
  });
  it("uses the last point even when balances differ", () => {
    expect(currentNetWorth([pt("2030-12-10", 100, -40)], accounts)).toBe(60);
  });
});

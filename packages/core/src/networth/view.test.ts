import { describe, expect, it } from "vitest";
import type { Account, NetWorthPoint } from "../domain.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const account = (id: string, balanceCents: number, type: Account["type"] = "cash"): Account => ({
  id,
  source: "manual",
  externalId: id,
  name: id,
  institution: "x",
  type,
  subtype: "",
  balanceCents,
  updatedAt: "2030-12-10T00:00:00Z",
});
const point = (date: string, assetsCents: number, liabilitiesCents = 0): NetWorthPoint => ({
  date,
  assetsCents,
  liabilitiesCents,
});
const TODAY = "2030-12-10";
const view = (points: NetWorthPoint[], accounts: Account[], range: NetWorthRange = "ALL") =>
  netWorthView(points, accounts, TODAY, range, { whole: false });

describe("netWorthView change", () => {
  it("is last minus first of the range", () => {
    const points = [point("2030-06-10", 100_000), point("2030-12-10", 137_310)];
    expect(view(points, [account("a", 137_310)], "1Y").changeCents).toBe(37_310);
  });

  it("is the shown current figure minus the shown start figure", () => {
    const points = [point("2030-06-10", 100_040), point("2030-12-10", 137_060)];
    const shown = netWorthView(points, [account("a", 137_060)], TODAY, "1Y");
    expect([shown.startCents, shown.currentCents, shown.changeCents]).toEqual([
      100_000, 137_100, 37_100,
    ]);
  });

  it("is 0 for one point", () => {
    expect(view([point(TODAY, 500)], [account("a", 500)]).changeCents).toBe(0);
    expect(view([], [account("a", 500)]).changeCents).toBe(0);
  });

  it("is 0 when the range holds no point", () => {
    expect(view([point("2020-01-01", 500)], [account("a", 900)], "1M").changeCents).toBe(0);
  });
});

describe("netWorthView current", () => {
  const accounts = [
    account("a", 200_000),
    account("b", -40_000, "credit"),
    { ...account("old", 9_000), closedOn: "2030-01-01" },
  ];

  it("sums open accounts and leaves out closed ones", () => {
    expect(view([], accounts).currentCents).toBe(160_000);
    expect(view([point(TODAY, 3_500_000, -1_000_000)], accounts).currentCents).toBe(160_000);
  });

  it("sums every account type without negating liabilities again", () => {
    const mixed = [
      account("checking", 500_000),
      account("brokerage", 3_000_000, "investment"),
      account("card", -200_000, "credit"),
      account("loan", -800_000, "loan"),
    ];
    expect(view([], mixed).currentCents).toBe(2_500_000);
  });

  it("matches the open accounts even when the series ends elsewhere", () => {
    expect(view([point(TODAY, 100, -40)], accounts).currentCents).toBe(160_000);
  });

  it("is the same for every range", () => {
    const points = [point("2030-06-10", 1_000), point(TODAY, 2_000)];
    for (const range of ["1M", "3M", "6M", "YTD", "1Y", "ALL"] as const)
      expect(view(points, accounts, range).currentCents).toBe(160_000);
  });
});

describe("netWorthView series", () => {
  it("is assets plus liabilities per point, ending on the open total", () => {
    const points = [point("2030-12-08", 900, -100), point("2030-12-09", 1_000, -100)];
    expect(view(points, [account("a", 500)]).series).toEqual([
      { date: "2030-12-08", cents: 400 },
      { date: "2030-12-09", cents: 500 },
    ]);
  });

  it("falls back to the current balances as one point", () => {
    expect(view([], [account("a", 1_000), account("b", -400, "credit")]).series).toEqual([
      { date: TODAY, cents: 600 },
    ]);
  });

  describe("range windows", () => {
    const points = [
      point("2029-06-01", 1),
      point("2030-06-10", 2),
      point("2030-09-10", 3),
      point("2030-11-10", 4),
      point("2030-12-10", 5),
    ];
    const dates = (range: NetWorthRange) =>
      view(points, [account("a", 5)], range).series.map((p) => p.date);

    it("windows 1M and 3M by days", () => {
      expect(dates("1M")).toEqual(["2030-11-10", "2030-12-10"]);
      expect(dates("3M")).toEqual(["2030-11-10", "2030-12-10"]);
    });
    it("windows 6M by days", () => {
      expect(dates("6M")).toEqual(["2030-09-10", "2030-11-10", "2030-12-10"]);
    });
    it("starts YTD on January 1", () => {
      expect(dates("YTD")).toEqual(["2030-06-10", "2030-09-10", "2030-11-10", "2030-12-10"]);
    });
    it("windows 1Y by a year", () => {
      expect(dates("1Y")).toEqual(["2030-06-10", "2030-09-10", "2030-11-10", "2030-12-10"]);
    });
    it("returns everything for ALL", () => {
      expect(dates("ALL")).toHaveLength(5);
    });
  });
});

describe("netWorthView hidden accounts", () => {
  it("leaves a hidden account out of the current figure", () => {
    const hidden = { ...account("h", -1), hidden: true };
    expect(view([], [hidden]).currentCents).toBe(0);
    expect(view([point(TODAY, 500)], [account("a", 500), hidden]).currentCents).toBe(500);
  });
});

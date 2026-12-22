import { describe, expect, it } from "vitest";
import type { Account, NetWorthBandPoint } from "../domain.ts";
import { wealthRows, wealthTableRows, wealthTimeline } from "./timeline.ts";
import type { NetWorthRange } from "./view.ts";

const TODAY = "2030-12-10";

const account = (id: string, type: Account["type"], balanceCents: number): Account => ({
  id,
  source: "manual",
  externalId: id,
  name: id,
  institution: "x",
  type,
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T00:00:00Z`,
});

// A day of imported totals, shaped as netWorthSeries gives it: the net sits in the "other" band.
const imported = (date: string, assets: number, liabilities = 0): NetWorthBandPoint => ({
  date,
  cashCents: 0,
  investmentsCents: 0,
  otherCents: assets + liabilities,
  assetsCents: assets + liabilities,
  liabilitiesCents: 0,
});

const importedAccounts = (closedOn: string): Account[] =>
  ["assets", "liabilities"].map((kind) => ({
    ...account(`monarch:history-${kind}`, "other", 0),
    closedOn,
  }));

const split = (date: string, cash: number, investments: number, debt = 0, other = 0) => ({
  date,
  cashCents: cash,
  investmentsCents: investments,
  otherCents: other,
  assetsCents: cash + investments + other,
  liabilitiesCents: debt,
});

const real = [
  account("c", "cash", 10_000),
  account("i", "investment", 20_000),
  account("d", "credit", -5_000),
];
const accounts = [...real, ...importedAccounts("2030-12-07")];

const run = (points: NetWorthBandPoint[], acc: Account[], range: NetWorthRange = "ALL") =>
  wealthTimeline(points, acc, TODAY, range);

const history = [
  imported("2030-12-01", 24_000, -2_000),
  imported("2030-12-05", 26_000, -3_000),
  split("2030-12-07", 9_000, 19_000, -4_000),
  split(TODAY, 10_000, 20_000, -5_000),
];

describe("imported totals followed by accounts", () => {
  const t = run(history, accounts);

  it("marks the days before the first per-account balance", () => {
    expect(t.days.map((d) => d.split)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(t.splitFrom).toBe(6);
  });

  it("keeps the net worth of every early day and puts nothing in the bands", () => {
    const early = t.days.slice(0, 6);
    expect(early.map((d) => d.netWorthCents)).toEqual([
      22_000, 22_000, 22_000, 22_000, 23_000, 23_000,
    ]);
    for (const d of early)
      expect([d.cashCents, d.investmentsCents, d.otherCents, d.debtCents]).toEqual([0, 0, 0, 0]);
  });

  it("lists cash, investments and debt, never Other", () => {
    expect(t.bands).toEqual(["cash", "investments", "debt"]);
  });

  it("gives an early day net worth only, with no number for the split", () => {
    const rows = wealthRows(t.days[0]!, t);
    expect(rows.map((r) => [r.key, r.cents])).toEqual([
      ["cash", null],
      ["investments", null],
      ["debt", null],
      ["net", 22_000],
    ]);
  });

  it("gives a split day every row", () => {
    expect(wealthRows(t.days.at(-1)!, t).map((r) => r.cents)).toEqual([
      10_000, 20_000, -5_000, 25_000,
    ]);
  });

  it("leaves the table cells empty for early dates", () => {
    const rows = wealthTableRows(t.days, "1M");
    expect(rows.at(-1)?.split).toBe(false);
    expect(wealthRows(rows.at(-1)!, t).map((r) => r.cents)).toEqual([null, null, null, 22_000]);
  });
});

describe("only imported totals", () => {
  const t = run(
    [imported("2030-12-01", 24_000, -2_000), imported(TODAY, 30_000, -2_000)],
    [account("car", "other", 28_000), ...importedAccounts("2030-12-11")],
  );

  it("has no split and no bands, only net worth", () => {
    expect(t.splitFrom).toBeNull();
    expect(t.bands).toEqual([]);
    expect(wealthRows(t.days.at(-1)!, t).map((r) => r.key)).toEqual(["net"]);
    expect(t.days.at(-1)?.netWorthCents).toBe(28_000);
  });
});

describe("no imported totals", () => {
  const t = run(
    [split("2030-12-01", 9_000, 19_000, -4_000), split(TODAY, 10_000, 20_000, -5_000)],
    real,
  );

  it("splits every day", () => {
    expect(t.splitFrom).toBe(0);
    expect(t.days.every((d) => d.split)).toBe(true);
    expect(t.bands).toEqual(["cash", "investments", "debt"]);
  });

  it("lists only categories that have a balance", () => {
    const cashOnly = run(
      [split("2030-12-01", 100, 0), split(TODAY, 200, 0)],
      [account("c", "cash", 200)],
    );
    expect(cashOnly.bands).toEqual(["cash"]);
  });
});

describe("a real Other account", () => {
  const car = account("car", "other", 40_000);

  it("still shows as Other next to imported totals", () => {
    const t = run(
      [imported("2030-12-01", 60_000), split(TODAY, 10_000, 20_000, 0, 40_000)],
      [
        account("c", "cash", 10_000),
        account("i", "investment", 20_000),
        car,
        ...importedAccounts(TODAY),
      ],
    );
    expect(t.bands).toEqual(["cash", "investments", "other"]);
    expect(wealthRows(t.days.at(-1)!, t).map((r) => r.name)).toEqual([
      "Cash",
      "Investments",
      "Other",
      "Net worth",
    ]);
    expect(t.days[0]?.otherCents).toBe(0);
  });
});

describe("a range that starts after the split", () => {
  const points = [
    imported("2030-09-01", 20_000),
    split("2030-10-01", 1_000, 5_000),
    split("2030-11-01", 1_000, 0),
    split("2030-11-20", 1_000, 0),
    split(TODAY, 1_000, 0),
  ];
  const acc = [account("c", "cash", 1_000), ...importedAccounts("2030-10-01")];

  it("marks every visible day as split", () => {
    const t = run(points, acc, "1M");
    expect(t.splitFrom).toBe(0);
    expect(t.days.every((d) => d.split)).toBe(true);
  });

  it("starts the split part-way through a range that covers both", () => {
    const t = run(points, acc, "ALL");
    expect(t.days[0]?.split).toBe(false);
    expect(t.splitFrom).toBe(30);
  });

  it("drops a category that only existed before the visible range", () => {
    expect(run(points, acc, "1M").bands).toEqual(["cash"]);
    expect(run(points, acc, "ALL").bands).toEqual(["cash", "investments"]);
  });
});

describe("totals do not change", () => {
  it("keeps net worth on every day the same as the points give", () => {
    const t = run(history, accounts);
    expect(t.days.at(-1)?.netWorthCents).toBe(25_000);
    expect(t.days[0]?.netWorthCents).toBe(22_000);
  });
});

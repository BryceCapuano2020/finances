import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, NetWorthBandPoint } from "../domain.ts";
import { alignBands, wealthAxis, wealthBand, wealthTableRows, wealthTimeline } from "./timeline.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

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

const band = (
  date: string,
  cash: number,
  investments: number,
  debt: number,
  other = 0,
): NetWorthBandPoint => ({
  date,
  cashCents: cash,
  investmentsCents: investments,
  otherCents: other,
  assetsCents: cash + investments + other,
  liabilitiesCents: debt,
});

const open = (cash: number, investments: number, debt: number, other = 0): Account[] => [
  account("c", "cash", cash),
  account("i", "investment", investments),
  account("d", "credit", debt),
  ...(other ? [account("o", "other", other)] : []),
];

const only = (points: NetWorthBandPoint[], accounts: Account[], range: NetWorthRange = "ALL") =>
  wealthTimeline(points, accounts, TODAY, range);

const dayRow = (d: ReturnType<typeof only>["days"][number] | undefined) => [
  d?.cashCents,
  d?.investmentsCents,
  d?.otherCents,
  d?.debtCents,
  d?.netWorthCents,
];

describe("wealthBand", () => {
  it.each([
    ["cash", 5, "cash"],
    ["investment", 5, "investments"],
    ["other", 5, "other"],
    ["credit", -5, "debt"],
    ["loan", -5, "debt"],
    ["credit", 5, "debt"],
  ] as const)("maps %s to %s", (type, cents, expected) => {
    expect(wealthBand(account("a", type, cents), cents)).toBe(expected);
  });

  it("uses the sign when there is no account row", () => {
    expect(wealthBand(undefined, -700)).toBe("debt");
    expect(wealthBand(undefined, 0)).toBe("other");
    expect(wealthBand(undefined, 700)).toBe("other");
  });
});

describe("wealthTimeline days", () => {
  it("plain", () => {
    const t = only([band(TODAY, 10_000, 20_000, -5_000)], open(10_000, 20_000, -5_000));
    expect(dayRow(t.days[0])).toEqual([10_000, 20_000, 0, -5_000, 25_000]);
    expect(t.bands).not.toContain("other");
    expect(t.bands).toContain("debt");
  });

  it("other asset", () => {
    const t = only([band(TODAY, 0, 0, 0, 40_000)], open(0, 0, 0, 40_000));
    expect(t.days[0]?.otherCents).toBe(40_000);
    expect(t.bands).toContain("other");
  });

  it("no other", () => {
    const t = only([band(TODAY, 1, 1, 0)], open(1, 1, 0));
    expect(t.bands).toEqual(["cash", "investments"]);
  });

  it("moves an overpaid card into cash", () => {
    const t = only([band(TODAY, 1_000, 0, 300)], open(1_000, 0, 300));
    expect(dayRow(t.days[0])).toEqual([1_300, 0, 0, 0, 1_300]);
  });

  it("clamps an overdrawn band and adds the shortfall to debt", () => {
    const t = only([band(TODAY, -200, 5_000, -100)], open(-200, 5_000, -100));
    expect(dayRow(t.days[0])).toEqual([0, 5_000, 0, -300, 4_700]);
  });

  it("holds the last point on gap days", () => {
    const points = [band("2030-12-07", 100, 0, 0), band(TODAY, 400, 0, 0)];
    const t = only(points, open(400, 0, 0), "ALL");
    expect(t.days).toHaveLength(4);
    expect(t.days.map((d) => d.cashCents)).toEqual([100, 100, 100, 400]);
  });

  it("returns one row for one point and none of the change", () => {
    const t = only([band(TODAY, 100, 0, 0)], open(100, 0, 0));
    expect(t.days).toHaveLength(1);
  });

  it("builds one row from the open accounts when there are no points", () => {
    const t = only([], open(10_000, 20_000, -5_000, 40_000));
    expect(t.days).toHaveLength(1);
    expect(t.days[0]?.date).toBe(TODAY);
    expect(dayRow(t.days[0])).toEqual([10_000, 20_000, 40_000, -5_000, 65_000]);
  });

  it("starts on the range start and fills every day", () => {
    const points = [band("2028-12-10", 1_000, 0, 0), band(TODAY, 1_000, 0, 0)];
    const t = only(points, open(1_000, 0, 0), "1M");
    expect(t.days[0]?.date).toBe("2030-11-10");
    expect(t.days).toHaveLength(31);
    expect(t.days.at(-1)?.date).toBe(TODAY);
  });

  it("starts on the first point when it is later than the range start", () => {
    const t = only([band("2030-12-05", 1, 0, 0), band(TODAY, 1, 0, 0)], open(1, 0, 0), "1Y");
    expect(t.days[0]?.date).toBe("2030-12-05");
  });

  it("counts an unknown account by sign", () => {
    const t = only([band(TODAY, 0, 0, -700)], []);
    expect(t.days).toHaveLength(1);
  });

  it("puts negative net worth below zero and sums the bands to it", () => {
    const t = only([band(TODAY, 1_000, 0, -4_000)], open(1_000, 0, -4_000));
    expect(dayRow(t.days[0])).toEqual([1_000, 0, 0, -4_000, -3_000]);
    expect(t.axis.lo).toBeLessThanOrEqual(-4_000);
  });

  it("sums the bands to net worth on every day after the shift", () => {
    const points = Array.from({ length: 20 }, (_, i) =>
      band(addDays("2030-11-21", i), 1_000 + i, 2_000, -500 - i, i % 3 === 0 ? 0 : -50),
    );
    const t = only(points, open(900, 2_100, -480));
    for (const d of t.days)
      expect(d.cashCents + d.investmentsCents + d.otherCents + d.debtCents).toBe(d.netWorthCents);
  });
});

describe("alignBands", () => {
  it("shifts each band by its own constant", () => {
    const points = [band("2030-12-09", 9_000, 19_000, -5_500), band(TODAY, 10_000, 20_000, -5_000)];
    const aligned = alignBands(points, open(9_000, 20_000, -4_500));
    expect(aligned.map((p) => [p.cashCents, p.investmentsCents, p.liabilitiesCents])).toEqual([
      [8_000, 19_000, -5_000],
      [9_000, 20_000, -4_500],
    ]);
    expect(aligned.at(-1)?.assetsCents).toBe(29_000);
    expect(aligned.at(-1)?.assetsCents).toBe(
      (aligned.at(-1)?.cashCents ?? 0) +
        (aligned.at(-1)?.investmentsCents ?? 0) +
        (aligned.at(-1)?.otherCents ?? 0),
    );
  });

  it("ignores closed accounts", () => {
    const accounts = [
      ...open(9_000, 20_000, -4_500),
      { ...account("x", "cash", 77), closedOn: "2030-01-01" },
    ];
    const aligned = alignBands([band(TODAY, 10_000, 20_000, -5_000)], accounts);
    expect(aligned[0]?.cashCents).toBe(9_000);
  });

  it("returns nothing without points", () => {
    expect(alignBands([], open(1, 1, 1))).toEqual([]);
  });
});

describe("wealthAxis", () => {
  it("includes zero, covers the data and prints a minus only below zero", () => {
    const axis = wealthAxis(-861_500, 17_640_000);
    expect(axis.ticks.some((t) => t.cents === 0)).toBe(true);
    expect(axis.hi).toBeGreaterThanOrEqual(17_640_000);
    expect(axis.lo).toBeLessThanOrEqual(-861_500);
    expect(axis.ticks.every((t) => t.label.startsWith("-") === t.cents < 0)).toBe(true);
    expect(axis.ticks.find((t) => t.cents === 0)?.label).toBe("$0");
  });

  it("stops one tick below the debt minimum", () => {
    const axis = wealthAxis(-861_500, 17_640_000);
    expect(axis.lo).toBe(-2_500_000);
    expect(axis.ticks[0]?.cents).toBe(-2_500_000);
    expect(axis.ticks[1]?.cents).toBe(0);
  });

  it("stops at zero without debt", () => {
    const axis = wealthAxis(0, 5_000_000);
    expect(Math.min(...axis.ticks.map((t) => t.cents))).toBe(0);
    expect(axis.lo).toBe(0);
  });

  it("positions the top tick at 1 and the bottom at 0", () => {
    const axis = wealthAxis(-100, 1_000);
    expect(axis.position(axis.lo)).toBe(0);
    expect(axis.position(axis.hi)).toBe(1);
  });
});

describe("wealthTableRows", () => {
  const daily = (from: string, to: string) =>
    wealthTimeline([band(from, 100, 0, 0), band(to, 100, 0, 0)], open(100, 0, 0), to, "ALL").days;

  it("lists every day for 1M, newest first", () => {
    const days = daily("2030-11-10", TODAY);
    const rows = wealthTableRows(days, "1M");
    expect(rows).toHaveLength(31);
    expect(rows[0]?.date).toBe(TODAY);
    expect(rows.at(-1)?.date).toBe("2030-11-10");
  });

  it("lists month ends and the final day for longer ranges", () => {
    const days = daily("2030-09-11", TODAY);
    expect(wealthTableRows(days, "3M").map((r) => r.date)).toEqual([
      TODAY,
      "2030-11-30",
      "2030-10-31",
      "2030-09-30",
    ]);
  });

  it("lists the final day once when it is a month end", () => {
    const days = daily("2030-09-11", "2030-11-30");
    expect(wealthTableRows(days, "3M").map((r) => r.date)).toEqual([
      "2030-11-30",
      "2030-10-31",
      "2030-09-30",
    ]);
  });
});

describe("chip and chart agree on sparse data", () => {
  const sparse = (cash: boolean) => [
    band("2030-01-01", cash ? 10_000 : 4_000, cash ? 0 : 6_000, 0),
    band("2030-06-01", cash ? 15_000 : 6_000, cash ? 0 : 9_000, 0),
    band(TODAY, cash ? 20_000 : 8_000, cash ? 0 : 12_000, 0),
  ];
  const accounts = (cash: boolean) => (cash ? open(20_000, 0, 0) : open(8_000, 12_000, 0));

  it.each([true, false])("matches last minus first day, cash only %s", (cash) => {
    for (const range of ["1M", "3M", "6M", "YTD", "1Y", "ALL"] as const) {
      const days = wealthTimeline(sparse(cash), accounts(cash), TODAY, range).days;
      const view = netWorthView(sparse(cash), accounts(cash), TODAY, range);
      const first = days[0]?.netWorthCents ?? 0;
      const last = days.at(-1)?.netWorthCents ?? 0;
      expect(view.changeCents, range).toBe(days.length > 1 ? last - first : 0);
    }
  });

  it("holds the value before the range start", () => {
    const view = netWorthView(sparse(true), accounts(true), TODAY, "3M");
    expect(view.changeCents).toBe(5_000);
  });
});

describe("wealthTimeline hidden accounts", () => {
  it("leaves a hidden account out of every band", () => {
    const hidden = { ...account("h", "cash", -1), hidden: true };
    expect(dayRow(only([], [hidden]).days.at(-1))).toEqual([0, 0, 0, 0, 0]);
    const points = [band(TODAY, 100, 200, -50)];
    expect(dayRow(only(points, [...open(100, 200, -50), hidden]).days.at(-1))).toEqual([
      100, 200, 0, -50, 250,
    ]);
  });
});

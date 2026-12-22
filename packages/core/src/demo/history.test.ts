import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { alignBands, wealthTimeline } from "../networth/index.ts";
import { demoAccounts } from "./accounts.ts";
import { demoAccountHistory, demoInvestments, demoNetWorth } from "./history.ts";
import { DEMO_TODAY } from "./today.ts";

const total = (values: number[]) => values.reduce((sum, v) => sum + v, 0);
const from = (days: number) => addDays(DEMO_TODAY, -days);

describe("demoNetWorth", () => {
  it.each([
    {
      backfill: true,
      first: {
        cashCents: 2_899_500,
        investmentsCents: 5_390_000,
        otherCents: 0,
        assetsCents: 8_289_500,
        liabilitiesCents: -1_961_000,
      },
      assets: 14_488_008_515,
    },
    {
      backfill: false,
      first: {
        cashCents: -1_100_500,
        investmentsCents: 5_390_000,
        otherCents: 0,
        assetsCents: 4_289_500,
        liabilitiesCents: -1_961_000,
      },
      assets: 10_908_008_515,
    },
  ])("keeps its series with backfill $backfill", ({ backfill, first, assets }) => {
    const series = demoNetWorth(backfill);
    expect(series).toHaveLength(1096);
    expect(series[0]).toEqual({ date: "2023-12-11", ...first });
    expect(series.at(-1)).toEqual({
      date: DEMO_TODAY,
      cashCents: 6_184_500,
      investmentsCents: 11_960_000,
      otherCents: 0,
      assetsCents: 18_144_500,
      liabilitiesCents: -866_000,
    });
    expect(total(series.map((p) => p.assetsCents))).toBe(assets);
    expect(total(series.map((p) => p.liabilitiesCents))).toBe(-1_549_196_000);
    for (const p of series)
      expect(p.cashCents + p.investmentsCents + p.otherCents).toBe(p.assetsCents);
  });
});

describe("demoAccountHistory", () => {
  it.each([
    [
      365,
      2920,
      { accountId: "checking", date: "2025-12-10", balanceCents: -134_393 },
      3_660_122_389,
    ],
    [
      1095,
      8760,
      { accountId: "checking", date: "2023-12-11", balanceCents: -3_259_712 },
      -3_697_125_482,
    ],
  ])("keeps %i days", (days, length, first, sum) => {
    const rows = demoAccountHistory(from(days), DEMO_TODAY);
    expect(rows).toHaveLength(length);
    expect(rows[0]).toEqual(first);
    expect(rows.at(-1)).toEqual({ accountId: "auto", date: "2026-12-09", balanceCents: -620_000 });
    expect(total(rows.map((r) => r.balanceCents))).toBe(sum);
  });
});

describe("demoInvestments", () => {
  const point = (date: string, valueCents: number) => ({ date, valueCents });

  it.each([
    [365, 366, point("2025-12-10", 9_707_370), 11_960_000, 3_935_280_642, 3_964_270_461],
    [1095, 1096, point("2023-12-11", 8_066_960), 11_960_000, 10_985_264_033, 10_989_571_646],
  ])("keeps %i days", (days, length, first, last, sum, benchmarkSum) => {
    const { series, benchmark } = demoInvestments(from(days), DEMO_TODAY);
    expect(series).toHaveLength(length);
    expect(series[0]).toEqual(first);
    expect(series.at(-1)).toEqual(point(DEMO_TODAY, last));
    expect(total(series.map((p) => p.valueCents))).toBe(sum);
    expect(benchmark?.series).toHaveLength(length);
    expect(total(benchmark?.series.map((p) => p.valueCents) ?? [])).toBe(benchmarkSum);
  });

  it("is one point for the single point scenario", () => {
    const { series, benchmark } = demoInvestments(from(365), DEMO_TODAY, "single-point");
    expect(series).toEqual([point(DEMO_TODAY, 11_960_000)]);
    expect(benchmark?.series).toEqual(series);
  });

  it("has no benchmark without prices", () => {
    const { benchmark, series } = demoInvestments(from(365), DEMO_TODAY, "no-prices");
    expect(benchmark).toBeNull();
    expect(total(series.map((p) => p.valueCents))).toBe(3_935_280_642);
  });

  it("leaves out hidden accounts", () => {
    const { series, benchmark } = demoInvestments(from(365), DEMO_TODAY, null, ["brokerage"]);
    expect(series[0]).toEqual(point("2025-12-10", 4_723_821));
    expect(series.at(-1)).toEqual(point(DEMO_TODAY, 5_820_000));
    expect(total(series.map((p) => p.valueCents))).toBe(1_914_994_414);
    expect(total(benchmark?.series.map((p) => p.valueCents) ?? [])).toBe(1_929_101_610);
  });
});

describe("demo wealth bands", () => {
  it("aligns to the open accounts by type", () => {
    const last = alignBands(demoNetWorth(true), demoAccounts()).at(-1);
    expect(last).toMatchObject({
      cashCents: 5_680_000,
      investmentsCents: 11_960_000,
      otherCents: 0,
      liabilitiesCents: -861_500,
    });
  });

  it("reads $167,785 on the last day and keeps the bands whole", () => {
    const t = wealthTimeline(demoNetWorth(true), demoAccounts(), DEMO_TODAY, "1Y");
    expect(t.days.at(-1)?.netWorthCents).toBe(16_778_500);
    expect(t.days).toHaveLength(366);
    expect(t.bands).not.toContain("other");
    for (const d of t.days)
      expect(d.cashCents + d.investmentsCents + d.otherCents + d.debtCents).toBe(d.netWorthCents);
  });
});

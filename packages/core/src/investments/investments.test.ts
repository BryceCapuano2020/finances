import { describe, expect, it } from "vitest";
import type { DatedBalance, InvestmentFlow, PricePoint } from "../domain.ts";
import { benchmarkReturn, contributionsSummary, timeWeightedReturn } from "./index.ts";

const bal = (date: string, balanceCents: number, accountId = "a"): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});
const flow = (date: string, amountCents: number): InvestmentFlow => ({
  accountId: "a",
  date,
  amountCents,
});
const px = (date: string, closeCents: number): PricePoint => ({ symbol: "SPY", date, closeCents });

describe("timeWeightedReturn", () => {
  it("is plain growth with no flows", () => {
    const r = timeWeightedReturn(
      [bal("2026-01-01", 10000), bal("2026-01-31", 11000)],
      [],
      "2026-01-01",
      "2026-01-31",
    );
    expect(r.total).toBeCloseTo(0.1);
    expect(r.annualized).toBeNull();
  });

  it("removes a mid-period contribution from the gain", () => {
    const balances = [bal("2026-01-01", 10000), bal("2026-01-15", 16000), bal("2026-01-31", 17600)];
    const r = timeWeightedReturn(balances, [flow("2026-01-15", 5000)], "2026-01-01", "2026-01-31");
    expect(r.total).toBeCloseTo((11000 / 10000) * (17600 / 16000) - 1);
  });

  it("subtracts a deposit only in the segment whose end balance includes it", () => {
    const balances = [bal("2026-01-01", 10000), bal("2026-01-10", 10500), bal("2026-01-31", 16800)];
    const r = timeWeightedReturn(balances, [flow("2026-01-15", 5000)], "2026-01-01", "2026-01-31");
    expect(r.total).toBeCloseTo((10500 / 10000) * (11800 / 10500) - 1);
  });

  it("treats a day-one contribution as part of the start value", () => {
    const balances = [bal("2026-01-01", 10000), bal("2026-01-31", 10500)];
    const r = timeWeightedReturn(balances, [flow("2026-01-01", 10000)], "2026-01-01", "2026-01-31");
    expect(r.total).toBeCloseTo(0.05);
  });

  it("handles a withdrawal", () => {
    const balances = [bal("2026-01-01", 10000), bal("2026-01-10", 6000), bal("2026-01-31", 6600)];
    const r = timeWeightedReturn(balances, [flow("2026-01-10", -5000)], "2026-01-01", "2026-01-31");
    expect(r.total).toBeCloseTo((11000 / 10000) * (6600 / 6000) - 1);
  });

  it("returns zero for a zero start value and skips to the funded period", () => {
    expect(timeWeightedReturn([], [], "2026-01-01", "2026-01-31").total).toBe(0);
    const balances = [bal("2026-01-10", 5000), bal("2026-01-31", 5500)];
    const r = timeWeightedReturn(balances, [flow("2026-01-10", 5000)], "2026-01-01", "2026-01-31");
    expect(r.total).toBeCloseTo(0.1);
  });

  it("sums several accounts and carries balances forward", () => {
    const balances = [
      bal("2026-01-01", 5000, "a"),
      bal("2026-01-01", 5000, "b"),
      bal("2026-01-31", 11000, "a"),
    ];
    expect(timeWeightedReturn(balances, [], "2026-01-01", "2026-01-31").total).toBeCloseTo(0.6);
  });

  it("annualizes spans over a year", () => {
    const r = timeWeightedReturn(
      [bal("2025-01-01", 10000), bal("2027-01-01", 12100)],
      [],
      "2025-01-01",
      "2027-01-01",
    );
    expect(r.total).toBeCloseTo(0.21);
    expect(r.annualized).toBeCloseTo(0.1, 2);
  });
});

describe("benchmarkReturn", () => {
  const prices = [px("2026-01-01", 10000), px("2026-01-03", 11000), px("2026-01-05", 12000)];

  it("grows the start value with the price and carries missing days", () => {
    const b = benchmarkReturn(prices, [], 20000, "2026-01-01", "2026-01-05");
    expect(b.series.map((p) => p.valueCents)).toEqual([20000, 20000, 22000, 22000, 24000]);
    expect(b.twr.total).toBeCloseTo(0.2);
  });

  it("buys and sells at the carried close on flow dates", () => {
    const b = benchmarkReturn(
      prices,
      [flow("2026-01-04", 11000), flow("2026-01-05", -12000)],
      20000,
      "2026-01-01",
      "2026-01-05",
    );
    expect(b.series.map((p) => p.valueCents)).toEqual([20000, 20000, 22000, 33000, 24000]);
    expect(b.twr.total).toBeCloseTo(1.1 * (36000 / 33000) - 1);
  });

  it("opens at the start value and ends higher from a higher start", () => {
    const run = (start: number) =>
      benchmarkReturn(prices, [flow("2026-01-04", 5000)], start, "2026-01-01", "2026-01-05").series;
    const low = run(10000);
    const high = run(30000);
    expect(low[0]?.valueCents).toBe(10000);
    expect(high[0]?.valueCents).toBe(30000);
    expect(high.at(-1)?.valueCents).toBeGreaterThan(low.at(-1)?.valueCents ?? 0);
  });

  it("starts from the first flow when the start value is zero", () => {
    const b = benchmarkReturn(prices, [flow("2026-01-03", 11000)], 0, "2026-01-01", "2026-01-05");
    expect(b.series.map((p) => p.valueCents)).toEqual([0, 0, 11000, 11000, 12000]);
    expect(b.twr.total).toBeCloseTo(12000 / 11000 - 1);
  });
});

describe("contributionsSummary", () => {
  it("is empty with no flows", () => {
    expect(contributionsSummary([], "2026-01-01", "2026-01-31")).toEqual({
      inCents: 0,
      outCents: 0,
      netCents: 0,
    });
  });

  it("totals in and out within the range", () => {
    const flows = [flow("2026-01-01", 5000), flow("2026-01-10", -2000), flow("2026-02-01", 9999)];
    expect(contributionsSummary(flows, "2026-01-01", "2026-01-31")).toEqual({
      inCents: 5000,
      outCents: 2000,
      netCents: 3000,
    });
  });
});

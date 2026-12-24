import { describe, expect, it } from "vitest";
import type { Account, DatedBalance, PricePoint } from "../domain.ts";
import { investmentPerformance } from "./performance.ts";

const account = (id: string, balanceCents: number): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: `Brokerage Account (...${id})`,
  institution: "Test Broker",
  type: "investment",
  subtype: "brokerage",
  balanceCents,
  updatedAt: "2030-12-10T00:00:00Z",
  depositsKnownSince: "2030-01-01",
  depositsCheckedOn: "2030-12-10",
});
const bal = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});
const px = (date: string, closeCents: number): PricePoint => ({ symbol: "SPY", date, closeCents });

const from = "2030-01-01";
const to = "2030-12-10";

const messy = () => {
  const accounts = [account("a1b2", 1_100_000), account("c3d4", 400_000)];
  const balances = [
    bal("a1b2", "2030-03-01", 1_000_000),
    bal("a1b2", "2030-06-01", 1_040_000),
    bal("a1b2", "2030-12-08", 1_050_000),
  ];
  const prices = [px("2029-12-28", 40_000), px("2030-06-03", 44_000), px("2030-12-01", 46_000)];
  return investmentPerformance({ accounts, balances, flows: [], prices }, from, to);
};

describe("investmentPerformance on live shapes", () => {
  it("has no spike: the last point leaves out accounts with no history", () => {
    const last = messy().series.at(-1);
    expect(last?.date).toBe(to);
    expect(last?.valueCents).toBe(1_100_000);
  });

  it("starts the series at the first valued day", () => {
    const first = messy().series[0];
    expect(first).toEqual({ date: "2030-03-01", valueCents: 1_000_000 });
  });

  it("keeps SPY at its last known value when prices end early", () => {
    const spy = messy().benchmark;
    expect(spy?.series.at(-1)?.date).toBe(to);
    expect(spy?.series[0]?.valueCents).toBe(1_000_000);
    expect(spy?.series.at(-1)?.valueCents).toBeGreaterThan(1_000_000);
  });

  it("computes the return from the first start value", () => {
    const out = messy();
    expect(out.twr?.total).toBeCloseTo(1_050_000 / 1_000_000 - 1);
    expect(out.benchmark?.twr.total).toBeCloseTo(46_000 / 40_000 - 1, 1);
  });

  it("still tiles the full live portfolio value", () => {
    expect(messy().portfolioValueCents).toBe(1_500_000);
  });
});

describe("whether deposits cover the whole range", () => {
  const invested = {
    ...account("a", 200_000),
    depositsKnownSince: "2029-01-01",
    depositsCheckedOn: "2030-12-31",
  };
  const balances = [
    { accountId: "a", date: "2030-01-01", balanceCents: 100_000 },
    { accountId: "a", date: "2030-12-31", balanceCents: 200_000 },
  ];
  const covered = (more: Partial<typeof invested>) =>
    investmentPerformance(
      {
        accounts: [{ ...invested, ...more }],
        balances,
        flows: [],
        prices: [],
      },
      "2030-01-01",
      "2030-12-31",
    ).availability.flows;

  it("is so only when they are known from the start and read lately", () => {
    expect(covered({})).toBe(true);
    expect(covered({ depositsKnownSince: "2030-06-01" })).toBe(false);
    expect(covered({ depositsCheckedOn: "2030-12-01" })).toBe(false);
  });
});

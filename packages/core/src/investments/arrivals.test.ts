import { describe, expect, it } from "vitest";
import type { Account, DatedBalance, InvestmentFlow, PricePoint } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";

const FROM = "2030-01-01";
const TO = "2030-12-31";
const invest = (id: string, balanceCents: number): Account => ({
  ...account({ id, balanceCents }),
  type: "investment",
  depositsKnownSince: "2000-01-01",
  depositsCheckedOn: TO,
  updatedAt: TO,
});
const at = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});
const flow = (accountId: string, date: string, amountCents: number): InvestmentFlow => ({
  accountId,
  date,
  amountCents,
});
const flatSpy: PricePoint[] = [{ symbol: "SPY", date: FROM, closeCents: 100 }];

const old = [at("a", FROM, 1_000_000), at("a", TO, 1_100_000)];
const perform = (balances: DatedBalance[], flows: InvestmentFlow[] = []) =>
  investmentPerformance(
    {
      accounts: [invest("a", 1_100_000), invest("b", balances.at(-1)?.balanceCents ?? 0)],
      balances: [...old, ...balances],
      flows,
      prices: flatSpy,
    },
    FROM,
    TO,
  );

describe("an account that arrives inside the range", () => {
  const linked = [at("b", "2030-07-01", 500_000), at("b", TO, 500_000)];

  it("is money arriving, not a gain", () => {
    const out = perform(linked);
    expect(out.twr?.total).toBeCloseTo(0.1 * (10 / 15), 2);
    expect(out.benchmark?.twr.total).toBeCloseTo(0, 10);
    expect(out.contributions?.netCents).toBe(0);
  });

  it.each(["2030-06-01", "2030-07-01"])("already holds a deposit dated %s", (date) => {
    const out = perform(linked, [flow("b", date, 200_000)]);
    expect(out.twr?.total).toBeCloseTo(perform(linked).twr?.total ?? Number.NaN, 10);
    expect(out.benchmark?.twr.total).toBeCloseTo(0, 10);
    expect(out.contributions?.netCents).toBe(200_000);
  });

  it("still takes a deposit dated after its first balance out of the gain", () => {
    const paid = [at("b", "2030-07-01", 500_000), at("b", TO, 700_000)];
    const out = perform(paid, [flow("b", "2030-09-01", 200_000)]);
    const unpaid = perform(linked);
    expect(out.twr?.total).toBeCloseTo(unpaid.twr?.total ?? Number.NaN, 2);
  });

  it("arrives with its first money when it begins at zero", () => {
    const out = perform([at("b", "2030-03-01", 0), ...linked]);
    expect(out.twr?.total).toBeCloseTo(perform(linked).twr?.total ?? Number.NaN, 10);
  });
});

describe("an account emptied inside the range", () => {
  const closed = [at("b", FROM, 500_000), at("b", "2030-07-01", 0), at("b", TO, 0)];

  it("leaves with its last balance, not as a loss", () => {
    const out = perform(closed);
    expect(out.twr?.total).toBeCloseTo(0.1, 2);
    expect(out.benchmark?.twr.total).toBeCloseTo(0, 10);
    expect(out.contributions?.netCents).toBe(0);
  });

  it("does not take a reported withdrawal out twice", () => {
    const out = perform(closed, [flow("b", "2030-06-15", -500_000)]);
    expect(out.twr?.total).toBeCloseTo(perform(closed).twr?.total ?? Number.NaN, 10);
    expect(out.contributions?.netCents).toBe(-500_000);
  });
});

describe("an account that empties and fills again", () => {
  const unchanged = (balances: DatedBalance[]) =>
    investmentPerformance(
      {
        accounts: [invest("a", 1_000_000), invest("b", balances.at(-1)?.balanceCents ?? 0)],
        balances: [at("a", FROM, 1_000_000), at("a", TO, 1_000_000), ...balances],
        flows: [],
        prices: flatSpy,
      },
      FROM,
      TO,
    ).twr?.total;

  it.each([
    [
      "inside the range",
      [at("b", FROM, 500_000), at("b", "2030-03-01", 0), at("b", "2030-07-01", 1_500_000)],
    ],
    [
      "emptied before it",
      [at("b", "2029-06-01", 500_000), at("b", "2029-12-01", 0), at("b", "2030-07-01", 500_000)],
    ],
  ])("gains nothing, %s", (_, balances) => {
    expect(unchanged(balances)).toBeCloseTo(0, 10);
  });
});

describe("the SPY comparison when a grown account leaves", () => {
  const doubling: PricePoint[] = [
    { symbol: "SPY", date: FROM, closeCents: 100 },
    { symbol: "SPY", date: "2030-06-01", closeCents: 200 },
  ];
  const out = investmentPerformance(
    {
      accounts: [invest("a", 100_000), invest("b", 0)],
      balances: [
        at("a", FROM, 100_000),
        at("a", TO, 100_000),
        at("b", FROM, 900_000),
        at("b", "2030-03-01", 1_800_000),
        at("b", "2030-03-02", 0),
      ],
      flows: [],
      prices: doubling,
    },
    FROM,
    TO,
  );

  it("sells the same share of the comparison, never more than it holds", () => {
    expect(out.benchmark?.twr.total).toBeCloseTo(1, 4);
    expect(Math.min(...(out.benchmark?.series ?? []).map((p) => p.valueCents))).toBeGreaterThan(0);
  });
});

describe("a deposit between an arrival and a departure", () => {
  it("is still taken out of the gain", () => {
    const balances = [
      at("b", "2030-02-01", 500_000),
      at("b", "2030-05-01", 700_000),
      at("b", "2030-09-01", 0),
    ];
    const out = perform(balances, [flow("b", "2030-04-01", 200_000)]);
    expect(out.twr?.total).toBeCloseTo(0.1, 2);
  });
});

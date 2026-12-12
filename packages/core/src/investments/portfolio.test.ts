import { describe, expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { portfolioValue, withPortfolioValue } from "./portfolio.ts";

const account = (over: Partial<Account> & { id: string }): Account => ({
  source: "manual",
  externalId: over.id,
  name: over.id,
  institution: "Test",
  type: "investment",
  subtype: "brokerage",
  balanceCents: 0,
  updatedAt: "2026-12-15T00:00:00Z",
  ...over,
});

describe("portfolioValue", () => {
  it("sums open investment accounts only", () => {
    const accounts = [
      account({ id: "a", balanceCents: 100000 }),
      account({ id: "b", balanceCents: 25050 }),
      account({ id: "c", balanceCents: 999, closedOn: "2026-01-01" }),
      account({ id: "d", balanceCents: 777, type: "cash" }),
    ];
    expect(portfolioValue(accounts)).toBe(125050);
  });
});

describe("withPortfolioValue", () => {
  const series = [
    { date: "2026-12-13", valueCents: 100 },
    { date: "2026-12-14", valueCents: 110 },
  ];

  it("appends today when the series stops earlier", () => {
    const next = withPortfolioValue(series, "2026-12-15", 125050);
    expect(next.at(-1)).toEqual({ date: "2026-12-15", valueCents: 125050 });
    expect(next).toHaveLength(3);
  });

  it("replaces today's point", () => {
    const next = withPortfolioValue(
      [...series, { date: "2026-12-15", valueCents: 1 }],
      "2026-12-15",
      125050,
    );
    expect(next).toHaveLength(3);
    expect(next.at(-1)?.valueCents).toBe(125050);
  });
});

import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";

const WALKS = [
  "every",
  "filter",
  "find",
  "findLast",
  "flatMap",
  "forEach",
  "map",
  "reduce",
  "some",
  Symbol.iterator,
] as const;

const elementsVisited = (run: () => void): number => {
  const proto = Array.prototype as unknown as Record<
    PropertyKey,
    (this: unknown[], ...a: unknown[]) => unknown
  >;
  const kept = WALKS.map((name) => [name, proto[name]] as const);
  let visited = 0;
  for (const [name, walk] of kept)
    proto[name] = function (...args) {
      visited += this.length;
      return walk?.apply(this, args);
    };
  try {
    run();
  } finally {
    for (const [name, walk] of kept) if (walk) proto[name] = walk;
  }
  return visited;
};

const history = (years: number) => {
  const days = 365 * years;
  const day = (i: number) => addDays("2030-01-01", i);
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const input = {
    accounts: ids.map((id) => ({
      ...account({ id, balanceCents: 2_000_000 }),
      type: "investment" as const,
      depositsKnownSince: "2000-01-01",
      depositsCheckedOn: day(days - 1),
      updatedAt: day(days - 1),
    })),
    balances: ids.flatMap((accountId, k) =>
      Array.from({ length: days }, (_, i) => ({
        accountId,
        date: day(i),
        balanceCents: 1_000_000 + Math.floor((i + k) / 30) * 50_000 + ((i * 7919) % 2000),
      })),
    ),
    flows: ids.flatMap((accountId, k) =>
      Array.from({ length: 12 * years }, (_, m) => ({
        accountId,
        date: day(m * 30 + k),
        amountCents: 50_000,
      })),
    ),
    prices: Array.from({ length: days }, (_, i) => ({
      symbol: "SPY",
      date: day(i),
      closeCents: 100 + (i % 17),
    })),
  };
  return () => investmentPerformance(input, day(0), day(days - 1));
};

describe("investmentPerformance over a long history", () => {
  it("visits about four times as much for four times the days", () => {
    const short = elementsVisited(history(1));
    const long = elementsVisited(history(4));
    expect(long / short).toBeLessThan(6);
  });
});

import fc from "fast-check";
import { expect, test } from "vitest";
import type { Account } from "../domain.ts";
import { investmentPerformance, valueAtRangeEnd } from "../investments/performance.ts";
import { rangeSeries } from "./range.ts";

const TODAY = "2030-12-10";
const points = [
  { date: "2029-11-30", cents: 950 },
  { date: "2029-12-31", cents: 1_000 },
];

test("leaves a past range as it was, and ends one that reaches today on the live figure", () => {
  expect(rangeSeries(points, "2029-12-31", TODAY, 5_000)).toEqual(points);
  expect(rangeSeries(points, TODAY, TODAY, 5_000).at(-1)?.cents).toBe(5_000);
  expect(rangeSeries([], "2029-12-31", TODAY, 5_000)).toEqual([]);
  expect(rangeSeries([], TODAY, TODAY, 5_000)).toEqual([{ date: TODAY, cents: 5_000 }]);
});

const account: Account = {
  id: "inv",
  source: "plaid",
  externalId: "inv",
  name: "inv",
  institution: "x",
  type: "investment",
  subtype: "",
  balanceCents: 9_000,
  updatedAt: `${TODAY}T08:00:00Z`,
};

test("values a past range at what the accounts held on its last day", () => {
  const cents = fc.integer({ min: 1, max: 1_000_000 });
  fc.assert(
    fc.property(cents, cents, (then, now) => {
      const input = {
        accounts: [{ ...account, balanceCents: now }],
        balances: [
          { accountId: "inv", date: "2029-12-31", balanceCents: then },
          { accountId: "inv", date: TODAY, balanceCents: now },
        ],
        flows: [],
        heldAccountIds: [],
        prices: [],
      };
      const perf = investmentPerformance(input, "2029-01-01", "2029-12-31");
      expect(valueAtRangeEnd(input, perf)).toBe(then);
    }),
  );
});

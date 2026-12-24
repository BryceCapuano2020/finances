import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { DatedBalance, InvestmentFlow, IsoDate, PricePoint } from "../domain.ts";
import { returnFlows } from "./arrivals.ts";
import { carriedCloses, carriedTotal, carriedTotals } from "./carry.ts";
import { chainReturn } from "./chain.ts";
import { timeWeightedReturn } from "./twr.ts";

const day = fc.integer({ min: 0, max: 40 }).map((i) => addDays("2030-01-01", i));
const accountId = fc.constantFrom("a", "b", "c");
const cents = fc.integer({ min: -100_000, max: 100_000 });
const balances = fc.array(
  fc.record({ accountId, date: day, balanceCents: fc.integer({ min: 0, max: 100_000 }) }),
  { maxLength: 30 },
);
const flows = fc.array(fc.record({ accountId, date: day, amountCents: cents }), { maxLength: 15 });
const prices = fc.array(
  fc.record({
    symbol: fc.constant("SPY"),
    date: day,
    closeCents: fc.integer({ min: 1, max: 900 }),
  }),
  { maxLength: 15 },
);

const scannedClose = (all: PricePoint[], date: IsoDate) => {
  const sorted = [...all].sort((a, b) => a.date.localeCompare(b.date));
  return (sorted.filter((p) => p.date <= date).pop() ?? sorted[0])?.closeCents ?? 0;
};

const scannedReturn = (
  rows: DatedBalance[],
  paid: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
) => {
  const seen = (f: InvestmentFlow, date: IsoDate) =>
    rows.some((b) => b.accountId === f.accountId && b.date >= f.date && b.date <= date);
  const inside = paid.map((f) => f.date).filter((d) => d > from && d < to);
  const points = [...new Set([from, ...inside.sort(), to])];
  return points.slice(1).reduce((growth, end, i) => {
    const start = points[i] as IsoDate;
    const startValue = carriedTotal(rows, start);
    if (startValue <= 0) return growth;
    const during = paid
      .filter((f) => seen(f, end) && !seen(f, start))
      .reduce((sum, f) => sum + f.amountCents, 0);
    return growth * ((carriedTotal(rows, end) - during) / startValue);
  }, 1);
};

describe("indexed lookups agree with a scan of the history", () => {
  it("totals the balances carried to a day", () => {
    fc.assert(
      fc.property(balances, day, (rows, date) => {
        expect(carriedTotals(rows)(date)).toBe(carriedTotal(rows, date));
      }),
    );
  });

  it("finds the close carried to a day", () => {
    fc.assert(
      fc.property(prices, day, (all, date) => {
        expect(carriedCloses(all)(date)).toBe(scannedClose(all, date));
      }),
    );
  });

  it("chains a return over the same flows", () => {
    fc.assert(
      fc.property(balances, flows, day, day, (rows, paid, from, to) => {
        expect(timeWeightedReturn(rows, paid, from, to).total).toBe(
          scannedReturn(rows, paid, from, to) - 1,
        );
      }),
    );
  });

  it("counts a flow on the day it is dated unless told otherwise", () => {
    const value = (date: IsoDate) => (date < "2030-01-02" ? 100 : 160);
    const paid = [{ accountId: "a", date: "2030-01-02", amountCents: 50 }];
    expect(chainReturn(value, paid, "2030-01-01", "2030-01-03").total).toBeCloseTo(0.1, 10);
  });
});

it("looks past an unreadable day for the refill of an emptied account", () => {
  const rows = [
    ["2030-01-01", 100_000],
    ["2030-01-03", 0],
    ["2030-01-06", -5_000],
    ["2030-01-06", 0],
    ["2030-01-06", -5_000],
  ].map(([date, balanceCents]) => ({ accountId: "a", date, balanceCents }) as DatedBalance);
  const later = [{ accountId: "a", date: "2030-02-20", amountCents: -65_053 }];
  expect(returnFlows(rows, later, "2030-01-02", "2030-01-07")).not.toContainEqual(later[0]);
});

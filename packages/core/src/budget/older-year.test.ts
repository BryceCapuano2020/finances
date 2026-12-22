import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { comparePeriod, periodSpentCents } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { breakdownView } from "./hero.ts";
import { windowed } from "./older.ts";
import { spentInRange } from "./spend.ts";
import { yearView } from "./year.ts";

// Year figures reach past the twelve months of rows the app loads. All households are synthetic.

const car = category({ id: "car", variability: "flexible" });
const rent = category({ id: "rent", variability: "fixed" });

const spend = (date: string, cents: number, categoryId = "car"): Transaction =>
  tx({ id: `${categoryId}-${date}`, date, amountCents: -cents, categoryId });

const monthly = (year: number, cents: number, categoryId = "car") =>
  Array.from({ length: 12 }, (_, i) =>
    spend(`${year}-${String(i + 1).padStart(2, "0")}-05`, cents, categoryId),
  );

const household = (asOf: string, transactions: Transaction[]): Snapshot =>
  withSnapshot({ asOf, categories: [car, rent], transactions });

describe("last year after it starts to leave the window", () => {
  // $1,000 a month through 2026, read on 5 February 2027. January 2026 is no longer loaded.
  const full = household("2027-02-05", [...monthly(2026, 100_000), ...monthly(2026, 500, "rent")]);
  const loaded = windowed(full, "2026-02-01");
  const year = periodOf("year", "2026-01-01");

  it("keeps all twelve months", () => {
    const view = yearView(loaded, 2026, "2027-02-05", "2026-02-01");
    expect(view.totalCents).toBe(1_200_000);
    expect(view.months[0]).toEqual({ month: "2026-01", cents: 100_000 });
    expect(periodSpentCents(loaded, year, "2027-02-05")).toBe(1_206_000);
    expect(breakdownView(loaded, year.start, year.end).totalCents).toBe(1_206_000);
    expect(spentInRange(loaded, year.start, year.end)).toBe(1_206_000);
    expect(comparePeriod(loaded, year, "2027-02-05", "usual", "2026-02-01").spentCents).toBe(
      1_206_000,
    );
  });
});

describe("the year against last year", () => {
  // Car care was $100 a month last year and is $150 a month this year. Today is 15 December 2026.
  const full = household("2026-12-15", [...monthly(2025, 10_000), ...monthly(2026, 15_000)]);
  const loaded = windowed(full, "2025-12-01");

  it("has a biggest changes table outside January", () => {
    const [row] = yearView(loaded, 2026, "2026-12-15", "2025-12-01").changes;
    expect(row).toMatchObject({ name: "car", cents: 180_000, deltaCents: 60_000 });
  });

  it("offers last year as a comparison for the year", () => {
    const year = periodOf("year", "2026-01-01");
    const cmp = comparePeriod(loaded, year, "2026-12-31", "previous", "2025-12-01");
    expect([cmp.referenceComplete, cmp.referenceTotalCents]).toEqual([true, 120_000]);
  });

  it("averages a past year's months that are not loaded", () => {
    const later = windowed({ ...full, asOf: "2027-12-15" }, "2026-12-01");
    expect(yearView(later, 2025, "2027-12-15", "2026-12-01").avgCents).toBe(10_000);
  });
});

describe("year property: windowed history reads like full history", () => {
  const from = "2024-02-01";
  const today = "2025-02-10";
  // Two rows that net each other on either side of the window edge are not both loaded.
  const withinOneSide = (s: Snapshot): Snapshot => ({
    ...s,
    asOf: today,
    transferPairs: [],
    paybackLinks: [],
    // No pending row either: its posted row can sit on the other side of the edge.
    transactions: s.transactions.filter(
      (t) => (t.date >= from || t.amountCents < 0) && !(t.pending && t.date >= from),
    ),
  });

  it("shows the same year", () => {
    holds(fc.tuple(snapshotArb, fc.constantFrom(2024, 2025)), ([{ snapshot }, year]) => {
      const full = withinOneSide(snapshot);
      const cut = windowed(full, from);
      expect(yearView(cut, year, today, from)).toEqual(yearView(full, year, today));
      const period = periodOf("year", `${year}-01-01`);
      expect(periodSpentCents(cut, period, today)).toBe(periodSpentCents(full, period, today));
      const shown = (s: Snapshot) =>
        breakdownView(s, period.start, period.end).slices.map((c) => [c.categoryId, c.cents]);
      expect(shown(cut)).toEqual(shown(full));
    });
  });
});

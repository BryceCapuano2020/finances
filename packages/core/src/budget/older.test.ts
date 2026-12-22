import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { scopeSnapshot } from "../agent/scope.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { category, line, tx, withSnapshot } from "../insights/testkit.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { budgetFor } from "./for-month.ts";
import { windowed } from "./older.ts";

// The app loads twelve months of rows. Older spending arrives as monthly totals, and every figure
// must come out as if the whole history had been loaded. All households are synthetic.

const car = category({ id: "car", variability: "flexible", rollover: true });

const monthsFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addMonths(first, i));

const plans = (months: string[]) =>
  months.map((month) => line({ month, categoryId: "car", plannedCents: 10_000 }));

const spend = (id: string, date: string, cents: number, over: Partial<Transaction> = {}) =>
  tx({ id, date, amountCents: -cents, categoryId: "car", ...over });

const carried = (snapshot: Snapshot, month: string) => budgetFor(snapshot, month)[0]?.rolloverCents;

describe("rollover older than the loaded window", () => {
  // July 2025 to December 2026 at $100. Six quiet months bank $600, then each month spends $100.
  const months = monthsFrom("2025-07", 18);
  const full = withSnapshot({
    asOf: "2026-12-20",
    categories: [car],
    budget: plans(months),
    transactions: [
      spend("first", "2025-07-01", 1, { categoryId: null }),
      ...months.slice(6).map((m) => spend(m, `${m}-10`, 10_000)),
    ],
  });
  const loaded = windowed(full, "2025-12-01");

  it("loads only the rows in the window", () => {
    expect(loaded.transactions.every((t) => t.date >= "2025-12-01")).toBe(true);
  });

  it("still carries the $600 into December 2026", () => {
    expect([carried(full, "2026-12"), carried(loaded, "2026-12")]).toEqual([60_000, 60_000]);
  });

  it("keeps two years of unspent plan", () => {
    const history = withSnapshot({
      asOf: "2026-12-15",
      categories: [car],
      budget: plans(monthsFrom("2025-01", 24)),
      transactions: [spend("only", "2025-01-10", 100)],
    });
    // Jan 2025 to Nov 2026 is 23 months of $100, less the $1 spent.
    expect(carried(windowed(history, "2025-12-01"), "2026-12")).toBe(229_900);
  });

  it("leaves the totals of an account the caller may not see out of the sum", () => {
    const two = withSnapshot({
      asOf: "2026-12-15",
      categories: [car],
      budget: plans(monthsFrom("2025-01", 24)),
      transactions: [
        spend("mine", "2025-01-10", 100, { accountId: "a" }),
        spend("theirs", "2025-02-10", 500, { accountId: "b" }),
      ],
    });
    const scoped = scopeSnapshot(windowed(two, "2025-12-01"), (id) => id === "a");
    expect(carried(scoped, "2026-12")).toBe(229_900);
  });

  it("adds nothing to a snapshot with no older rows", () => {
    expect(windowed(full, "2025-07-01").older).toBeUndefined();
  });
});

describe("rollover property: windowed history reads like full history", () => {
  const from = "2024-02-01";
  const side = (s: Snapshot, id: string) =>
    (s.transactions.find((t) => t.id === id)?.date ?? "") >= from;
  // Two rows that net each other on either side of the window edge are not both loaded.
  const withinOneSide = (s: Snapshot): Snapshot => ({
    ...s,
    transferPairs: (s.transferPairs ?? []).filter((p) => side(s, p.outId) === side(s, p.inId)),
    paybackLinks: (s.paybackLinks ?? []).filter(
      (l) => side(s, l.chargeId) === side(s, l.paybackId),
    ),
    // The finder pairs rows by amount too, so keep one sign of amount on the far side.
    transactions: s.transactions.filter((t) => t.date >= from || t.amountCents < 0),
  });

  it("gives every category the same carried amount", () => {
    holds(fc.tuple(snapshotArb, fc.integer({ min: 0, max: 6 })), ([{ snapshot }, ahead]) => {
      const full = withinOneSide(snapshot);
      const month = addMonths(monthOf(from), ahead);
      expect(budgetFor(windowed(full, from), month)).toEqual(budgetFor(full, month));
    });
  });
});

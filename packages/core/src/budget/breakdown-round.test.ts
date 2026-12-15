import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { shownCents } from "../views/rounding.ts";
import { ledger, spend } from "./fixtures.ts";
import { periodBreakdown } from "./hero.ts";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const categories = ids.map((id) => category({ id, group: `group-${id}` }));
const cents = [43633, 26888, 6346, 25912, 2500, 5040, 4960, 3333];
const transactions = ids.map((id, i) => spend(`t-${id}`, "2026-12-02", cents[i] ?? 0, id));
const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
const view = periodBreakdown(snapshot, "2026-12-01", "2026-12-31");
const sorted = [...cents].sort((a, b) => b - a);

describe("periodBreakdown rounding", () => {
  it("rounds the total from the exact sum once", () => {
    expect(view.totalCents).toBe(shownCents(cents.reduce((a, b) => a + b, 0)));
  });

  it("rounds each category once on its own", () => {
    const top = view.slices.filter((s) => s.categoryId !== null);
    expect(top.map((s) => s.cents)).toEqual(sorted.slice(0, 5).map((c) => shownCents(c)));
  });

  it("rounds Other from its exact sum, each row inside once, and keeps Other last", () => {
    const other = view.slices.at(-1);
    expect(other?.categoryId).toBeNull();
    expect(other?.cents).toBe(shownCents(sorted.slice(5).reduce((a, b) => a + b, 0)));
    expect(other?.inside?.map((s) => s.cents)).toEqual(sorted.slice(5).map((c) => shownCents(c)));
  });

  it("keeps exact cents when whole dollars are off", () => {
    const exact = periodBreakdown(snapshot, "2026-12-01", "2026-12-31", { whole: false });
    expect(exact.totalCents).toBe(cents.reduce((a, b) => a + b, 0));
  });

  it("rows of one day round on their own, so they need not add to the total", () => {
    const day = periodBreakdown(
      ledger({
        asOf: "2026-12-10",
        categories: ["x", "y", "z"].map((id) => category({ id })),
        transactions: [
          spend("1", "2026-12-02", 250, "x"),
          spend("2", "2026-12-02", 149, "y"),
          spend("3", "2026-12-02", 150, "z"),
        ],
      }),
      "2026-12-01",
      "2026-12-31",
    );
    expect(day.slices.map((s) => s.cents)).toEqual([300, 200, 100]);
    expect(day.totalCents).toBe(500);
  });
});

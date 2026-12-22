import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { apportionShown, shownCents, sumCents } from "../views/rounding.ts";
import { ledger, spend } from "./fixtures.ts";
import { breakdownView } from "./hero.ts";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const categories = ids.map((id) => category({ id, group: `group-${id}` }));
const cents = [43633, 26888, 6346, 25912, 2500, 5040, 4960, 3333];
const transactions = ids.map((id, i) => spend(`t-${id}`, "2026-12-02", cents[i] ?? 0, id));
const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
const view = breakdownView(snapshot, "2026-12-01", "2026-12-31");
const sorted = [...cents].sort((a, b) => b - a);

describe("breakdownView rounding", () => {
  it("rounds the total from the exact sum once", () => {
    expect(view.totalCents).toBe(shownCents(cents.reduce((a, b) => a + b, 0)));
  });

  it("apportions the categories to the total by largest remainder", () => {
    const rest = sorted.slice(5).reduce((a, b) => a + b, 0);
    expect(view.slices.map((s) => s.cents)).toEqual(apportionShown([...sorted.slice(0, 5), rest]));
    expect(sumCents(view.slices.map((s) => s.cents))).toBe(view.totalCents);
  });

  it("keeps Other last and apportions the rows inside to it", () => {
    const other = view.slices.at(-1);
    expect(other?.categoryId).toBeNull();
    expect(other?.inside?.map((s) => s.cents)).toEqual(
      apportionShown(sorted.slice(5), true, other?.cents),
    );
  });

  it("keeps exact cents when whole dollars are off", () => {
    const exact = breakdownView(snapshot, "2026-12-01", "2026-12-31", { whole: false });
    expect(exact.totalCents).toBe(cents.reduce((a, b) => a + b, 0));
  });

  it("rows add up to the total with largest-remainder rounding", () => {
    const day = breakdownView(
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
    expect(day.slices.map((s) => s.cents)).toEqual([300, 100, 100]);
    expect(day.totalCents).toBe(500);
  });
});

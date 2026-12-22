import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { yearView } from "./year.ts";

// The year table compares each category with itself. All households are synthetic.

const flex = (id: string) => category({ id, variability: "flexible" });
const spend = (date: string, cents: number, categoryId: string): Transaction =>
  tx({ id: `${categoryId}-${date}`, date, amountCents: -cents, categoryId });

describe("a category that leaves Other", () => {
  const ids = ["a", "b", "c", "d", "e"];
  const snapshot = withSnapshot({
    asOf: "2027-01-20",
    categories: [...ids, "travel"].map(flex),
    transactions: [
      ...ids.flatMap((id, i) =>
        ["2026", "2027"].map((y) => spend(`${y}-01-05`, 60_000 - i * 5_000, id)),
      ),
      spend("2026-01-06", 10_000, "travel"),
      spend("2027-01-06", 65_000, "travel"),
    ],
  });

  // Travel went from $100 to $650: up $550, not up $650 from nothing.
  it("compares Travel with last year's Travel, and no Other with Other", () => {
    const { changes } = yearView(snapshot, 2027, "2027-01-20");
    expect(changes.map((c) => [c.name, c.deltaCents])).toEqual([["travel", 55_000]]);
  });
});

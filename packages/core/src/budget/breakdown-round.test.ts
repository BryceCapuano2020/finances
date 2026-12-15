import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { ledger, spend } from "./fixtures.ts";
import { periodBreakdown } from "./hero.ts";
import { roundedByKey } from "./round.ts";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const categories = ids.map((id) => category({ id, group: `group-${id}` }));
const cents = [43633, 26888, 6346, 25912, 2500, 5040, 4960, 3333];
const transactions = ids.map((id, i) => spend(`t-${id}`, "2026-12-02", cents[i] ?? 0, id));
const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
const slices = periodBreakdown(snapshot, "2026-12-01", "2026-12-31");
const total = Math.round(cents.reduce((a, b) => a + b, 0) / 100) * 100;

describe("periodBreakdown rounding", () => {
  it("adds its rows up to the rounded total", () => {
    expect(slices.reduce((t, s) => t + s.cents, 0)).toBe(total);
  });

  it("adds the rows inside Other up to Other", () => {
    const other = slices.find((s) => s.categoryId === null);
    expect(other?.inside?.reduce((t, s) => t + s.cents, 0)).toBe(other?.cents);
  });

  it("rounds every category the same way the other screens do", () => {
    const shared = roundedByKey(new Map(ids.map((id, i) => [id, cents[i] ?? 0])));
    const top = slices.filter((s) => s.categoryId !== null);
    for (const s of top) expect(s.cents).toBe(shared.get(s.categoryId ?? ""));
  });
});

import { describe, expect, it } from "vitest";
import { cashFlow } from "../flows/cash-flow.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { ledger } from "./fixtures.ts";
import { periodBreakdown } from "./hero.ts";
import { categoryAverages, flexibleSpentCents } from "./index.ts";

const rows = [
  tx({ id: "o", amountCents: -14800, categoryId: null, date: "2026-12-04" }),
  tx({ id: "i1", amountCents: 2000, categoryId: null, date: "2026-12-05" }),
  tx({ id: "i2", amountCents: 3000, categoryId: null, date: "2026-12-06" }),
  tx({ id: "u", amountCents: -1000, categoryId: "gone", date: "2026-12-07" }),
];
const snapshot = ledger({
  asOf: "2026-12-15",
  accounts: [account({ id: "a1" })],
  categories: [category({ id: "dining", variability: "flexible" })],
  transactions: rows,
});

describe("uncategorized money in nets everywhere", () => {
  it("in the period breakdown, once for every unknown category", () => {
    const { slices } = periodBreakdown(snapshot, "2026-12-01", "2026-12-31");
    expect(slices.map((s) => [s.name, s.cents])).toEqual([["Uncategorized", 10800]]);
  });

  it("in flexible spent", () => {
    expect(flexibleSpentCents(snapshot, "2026-12")).toBe(10800);
  });

  it("in cash flow", () => {
    const flow = cashFlow(snapshot, "2026-12-01", "2026-12-31");
    expect(flow.expenseCents).toBe(10800);
  });

  it("in the averages", () => {
    const lost = categoryAverages(snapshot, "2026-12", "2026-12-15").find(
      (a) => a.categoryId === "Uncategorized",
    );
    expect(lost).toBeDefined();
  });
});

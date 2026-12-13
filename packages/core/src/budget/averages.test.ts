import { describe, expect, it } from "vitest";
import { HALF_YEAR, ledger, monthly } from "./fixtures.ts";
import { categoryAverages } from "./index.ts";

const history = monthly("dining", HALF_YEAR, [10000, 20000, 30000, 40000, 50000, 60000]);
const snapshot = ledger({ asOf: "2026-12-13", transactions: history });
const diningAverage = (month: string, today: string) =>
  categoryAverages(snapshot, month, today).find((a) => a.categoryId === "dining");

describe("categoryAverages", () => {
  it("prorates the 6 month median to today inside the current month", () => {
    expect(diningAverage("2026-12", "2026-12-13")).toEqual({
      categoryId: "dining",
      avgMonthCents: 35000,
      avgToDateCents: Math.round((35000 * 13) / 31),
    });
  });

  it("uses the whole average for a past month and none for a future month", () => {
    expect(diningAverage("2026-11", "2026-12-13")?.avgToDateCents).toBe(30000);
    expect(diningAverage("2027-02", "2026-12-13")?.avgToDateCents).toBe(0);
  });

  it("is zero for a category with no history", () => {
    const none = categoryAverages(snapshot, "2026-12", "2026-12-13").find(
      (a) => a.categoryId === "rent",
    );
    expect(none).toEqual({ categoryId: "rent", avgMonthCents: 0, avgToDateCents: 0 });
  });
});

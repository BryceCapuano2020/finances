import { describe, expect, it } from "vitest";
import { tx } from "../insights/testkit.ts";
import { HALF_YEAR, ledger, monthly, spend } from "./fixtures.ts";
import { categoryAverages, flexibleSpentCents, projectedFlexibleCents } from "./index.ts";

const history = monthly("dining", HALF_YEAR, [10000, 20000, 30000, 40000, 50000, 60000]);
const snapshot = ledger({ asOf: "2026-12-13", transactions: history });
const diningAverage = (month: string, today: string) =>
  categoryAverages(snapshot, month, today).find((a) => a.categoryId === "dining");

describe("categoryAverages", () => {
  it("takes the median spending through the same day of the month", () => {
    expect(diningAverage("2026-12", "2026-12-13")).toEqual({
      categoryId: "dining",
      avgMonthCents: 35000,
      avgToDateCents: 35000,
    });
  });

  it("counts only history charged on or before today's day", () => {
    expect(diningAverage("2026-12", "2026-12-05")?.avgToDateCents).toBe(0);
    const early = ledger({
      asOf: "2026-12-13",
      transactions: [
        ...history,
        ...HALF_YEAR.map((m, i) => spend(`early-${m}`, `${m}-02`, (i + 1) * 1000)),
      ],
    });
    const found = categoryAverages(early, "2026-12", "2026-12-05").find(
      (a) => a.categoryId === "dining",
    );
    expect(found?.avgToDateCents).toBe(3500);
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

describe("flexibleSpentCents", () => {
  it("leaves out bills and counts pending charges", () => {
    const month = ledger({
      asOf: "2026-12-13",
      transactions: [
        spend("a", "2026-12-02", 4000),
        spend("rent", "2026-12-01", 150000, "rent"),
        spend("ins", "2026-12-03", 9000, "insurance"),
        tx({
          id: "p",
          date: "2026-12-12",
          amountCents: -2500,
          categoryId: "dining",
          pending: true,
        }),
      ],
    });
    expect(flexibleSpentCents(month, "2026-12")).toBe(6500);
  });
});

describe("projectedFlexibleCents", () => {
  const rows = [
    ...history,
    spend("rent-hist", "2026-11-02", 90000, "rent"),
    spend("now", "2026-12-04", 5000),
    spend("bill", "2026-12-02", 150000, "rent"),
  ];
  const month = ledger({ asOf: "2026-12-13", transactions: rows });

  it("projects flexible spending only, leaving bills out", () => {
    const withoutRent = ledger({
      asOf: "2026-12-13",
      transactions: [...history, spend("now", "2026-12-04", 5000)],
    });
    const projected = projectedFlexibleCents(month, "2026-12", "2026-12-08");
    expect(projected).toBeGreaterThan(5000);
    expect(projected).toBe(projectedFlexibleCents(withoutRent, "2026-12", "2026-12-08"));
  });

  it("is null outside the current month", () => {
    expect(projectedFlexibleCents(month, "2026-11", "2026-12-13")).toBeNull();
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addMonths } from "../dates.ts";
import { tx } from "../insights/testkit.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { categoryMonthly, categoryPace, categoryTopMerchants } from "./category-view.ts";
import { HALF_YEAR, income, ledger, monthly, spend } from "./fixtures.ts";
import { windowed } from "./older.ts";

const history = monthly("dining", HALF_YEAR, [10000, 20000, 30000, 40000, 50000, 60000]);

const snapshot = (extra = {}) =>
  ledger({
    asOf: "2026-12-15",
    transactions: [...history, spend("now", "2026-12-05", 45000), income("pay", "2026-12-01", 9)],
    budget: [{ month: "2026-12", categoryId: "dining", plannedCents: 40000, rolloverCents: 0 }],
    ...extra,
  });

describe("categoryMonthly", () => {
  it("returns twelve months ending at the month, with spend and plan", () => {
    const months = categoryMonthly(snapshot(), "dining", "2026-12");
    expect(months).toHaveLength(12);
    expect(months[0]?.month).toBe("2026-01");
    expect(months.at(-1)).toEqual({ month: "2026-12", cents: 45000, plannedCents: 40000 });
    expect(months.find((m) => m.month === "2026-08")).toEqual({
      month: "2026-08",
      cents: 30000,
      plannedCents: 0,
    });
  });
});

describe("categoryMonthly on a loaded year", () => {
  it("shows the months older than the loaded rows", () => {
    const full = snapshot();
    expect(categoryMonthly(windowed(full, "2026-10-01"), "dining", "2026-11")).toEqual(
      categoryMonthly(full, "dining", "2026-11"),
    );
  });

  it("matches the full history for any household, category and month", () => {
    holds(
      fc.record({
        household: snapshotArb,
        back: fc.integer({ min: 0, max: 20 }),
        shown: fc.integer({ min: 0, max: 24 }),
      }),
      ({ household: { snapshot: full, today }, back, shown }) => {
        const loaded = windowed(full, `${addMonths(today.slice(0, 7), -back)}-01`);
        const month = addMonths(today.slice(0, 7), -shown);
        for (const { id } of full.categories)
          expect(categoryMonthly(loaded, id, month)).toEqual(categoryMonthly(full, id, month));
      },
    );
  });
});

describe("categoryPace", () => {
  it("measures against the plan when one is set", () => {
    const pace = categoryPace(snapshot(), "dining", "2026-12", "2026-12-15");
    expect(pace).toMatchObject({
      spentCents: 45000,
      plannedCents: 40000,
      against: "plan",
      gapCents: 5000,
    });
  });

  it("measures against the average to date when there is no plan", () => {
    const pace = categoryPace(snapshot({ budget: [] }), "dining", "2026-12", "2026-12-15");
    expect(pace.against).toBe("avg");
    expect(pace.avgMonthCents).toBe(35000);
    expect(pace.avgToDateCents).toBe(35000);
    expect(pace.gapCents).toBe(10000);
  });

  it("has no reference without a plan or history", () => {
    const pace = categoryPace(
      ledger({ asOf: "2026-12-15", transactions: [spend("a", "2026-12-02", 1000)] }),
      "dining",
      "2026-12",
      "2026-12-15",
    );
    expect(pace.against).toBeNull();
  });
});

describe("categoryTopMerchants", () => {
  it("ranks merchants for the month and for the twelve months", () => {
    const rows = [
      tx({
        id: "a",
        date: "2026-12-02",
        amountCents: -3000,
        categoryId: "dining",
        merchant: "Cafe",
      }),
      tx({
        id: "b",
        date: "2026-12-03",
        amountCents: -5000,
        categoryId: "dining",
        merchant: "Diner",
      }),
      tx({
        id: "c",
        date: "2026-12-04",
        amountCents: -1000,
        categoryId: "dining",
        merchant: "Cafe",
      }),
      tx({
        id: "d",
        date: "2026-03-04",
        amountCents: -9000,
        categoryId: "dining",
        merchant: "Cafe",
      }),
    ];
    const top = categoryTopMerchants(
      ledger({ asOf: "2026-12-15", transactions: rows }),
      "dining",
      "2026-12",
    );
    expect(top.month).toEqual([
      { id: "Diner", name: "Diner", cents: 5000 },
      { id: "Cafe", name: "Cafe", cents: 4000 },
    ]);
    expect(top.year).toEqual([
      { id: "Cafe", name: "Cafe", cents: 13000 },
      { id: "Diner", name: "Diner", cents: 5000 },
    ]);
  });

  it("groups a renamed merchant under its source name and shows the newest name", () => {
    const row = (id: string, date: string, over = {}) =>
      tx({ id, date, amountCents: -1000, categoryId: "dining", merchant: "SQ CAFE", ...over });
    const rows = [
      row("a", "2026-12-02"),
      row("b", "2026-12-04", { merchant: "Corner Cafe", sourceMerchant: "SQ CAFE" }),
    ];
    const top = categoryTopMerchants(
      ledger({ asOf: "2026-12-15", transactions: rows }),
      "dining",
      "2026-12",
    );
    expect(top.month).toEqual([{ id: "SQ CAFE", name: "Corner Cafe", cents: 2000 }]);
  });
});

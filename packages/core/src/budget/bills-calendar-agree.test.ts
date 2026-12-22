import { describe, expect, it } from "vitest";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billCardRows, billsLeftCents } from "./bills.ts";
import { dueBills } from "./calendar.ts";
import { ledger } from "./fixtures.ts";

const TODAY = "2026-12-15";
const MONTH = "2026-12";

const snapshotWith = (over: Parameters<typeof ledger>[0]) => ledger({ asOf: TODAY, ...over });

const calendarUnpaidCents = (snapshot: ReturnType<typeof snapshotWith>): number =>
  dueBills(snapshot, TODAY, "2026-12-31")
    .filter((b) => b.date.startsWith(MONTH))
    .reduce((sum, b) => sum + b.amountCents, 0);

describe("the calendar and Bills left list the same unpaid fixed bills (#948)", () => {
  it("shows a bill paid on the last day of last month on its due day this month", () => {
    const snapshot = snapshotWith({
      categories: [category({ id: "rent", variability: "fixed" })],
      budget: [line({ categoryId: "rent", plannedCents: 100000 })],
      recurring: [
        stream({
          id: "s1",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -100000,
          lastDate: "2026-11-30",
          nextDate: null,
        }),
      ],
      transactions: [
        tx({
          id: "r1",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -100000,
          date: "2026-11-30",
        }),
      ],
    });
    expect(billsLeftCents(snapshot, MONTH, TODAY)).toBe(100000);
    expect(calendarUnpaidCents(snapshot)).toBe(100000);
  });

  it("does not show a bill again once a smaller charge paid it earlier in the month", () => {
    const snapshot = snapshotWith({
      categories: [category({ id: "electric", variability: "fixed" })],
      budget: [line({ categoryId: "electric", plannedCents: 5000 })],
      recurring: [
        stream({
          id: "s1",
          categoryId: "electric",
          merchant: "Power Co",
          amountCents: -5000,
          lastDate: "2026-11-23",
          nextDate: "2026-12-23",
        }),
      ],
      transactions: [
        tx({
          id: "e1",
          categoryId: "electric",
          merchant: "Power Co",
          amountCents: -4000,
          date: "2026-12-09",
        }),
      ],
    });
    const unpaid = billCardRows(snapshot, MONTH, TODAY).filter((r) => r.paidCents === null);
    expect(unpaid).toEqual([]);
    expect(billsLeftCents(snapshot, MONTH, TODAY)).toBe(0);
    expect(calendarUnpaidCents(snapshot)).toBe(0);
  });
});

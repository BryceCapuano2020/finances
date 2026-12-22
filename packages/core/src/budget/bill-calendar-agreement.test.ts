import { describe, expect, it } from "vitest";
import { monthEnd, monthOf } from "../dates.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billCardRows, billsLeftCents } from "./bills.ts";
import { dueBills } from "./calendar.ts";
import { ledger } from "./fixtures.ts";

const rent = category({ id: "rent", variability: "fixed" });
const electric = category({ id: "electric", variability: "fixed" });
const month = "2026-12";
const today = "2026-12-10";

const calendarUnpaid = (snapshot: ReturnType<typeof ledger>) =>
  dueBills(snapshot, today, monthEnd(month))
    .filter((b) => monthOf(b.date) === month)
    .reduce((sum, b) => sum + b.amountCents, 0);

describe("calendar and Bills left list the same unpaid fixed bills", () => {
  it("shows rent paid on the last day of last month and due again on the last day of this one", () => {
    const snapshot = ledger({
      categories: [rent],
      transactions: [
        tx({
          id: "rent-nov",
          date: "2026-11-30",
          amountCents: -100000,
          categoryId: "rent",
          merchant: "Landlord",
        }),
      ],
      recurring: [
        stream({
          id: "s-rent",
          merchant: "Landlord",
          amountCents: -100000,
          categoryId: "rent",
          lastDate: "2026-11-30",
          nextDate: "2026-11-30",
        }),
      ],
      budget: [line({ categoryId: "rent", month, plannedCents: 100000 })],
    });
    expect(billsLeftCents(snapshot, month, today)).toBe(100000);
    expect(calendarUnpaid(snapshot)).toBe(100000);
  });

  it("does not show electric as due when a smaller charge already paid it", () => {
    const snapshot = ledger({
      categories: [electric],
      transactions: [
        tx({
          id: "el-dec",
          date: "2026-12-09",
          amountCents: -4000,
          categoryId: "electric",
          merchant: "Power Co",
        }),
      ],
      recurring: [
        stream({
          id: "s-el",
          merchant: "Power Co",
          amountCents: -5000,
          categoryId: "electric",
          lastDate: "2026-11-23",
          nextDate: "2026-12-23",
        }),
      ],
      budget: [line({ categoryId: "electric", month, plannedCents: 5000 })],
    });
    const rows = billCardRows(snapshot, month, today);
    expect(rows.find((r) => r.categoryId === "electric")?.paidCents).toBe(4000);
    expect(billsLeftCents(snapshot, month, today)).toBe(0);
    expect(calendarUnpaid(snapshot)).toBe(0);
  });
});

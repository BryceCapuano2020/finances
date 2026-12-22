import { describe, expect, it } from "vitest";
import { monthEnd, monthOf } from "../dates.ts";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { billsView } from "../views/bills.ts";
import { calendarView } from "../views/spending.ts";
import { billCardRows, billsLeftCents } from "./bills.ts";
import { dueBills } from "./calendar.ts";

const snapshot = demoSnapshot();
const month = monthOf(DEMO_TODAY);
const total = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("bills agree (owner decision 2026-12-21: a bill counts in the month it is due)", () => {
  const unpaid = total(
    billCardRows(snapshot, month, DEMO_TODAY)
      .filter((r) => r.paidCents === null)
      .map((r) => r.planCents),
  );

  it("leaves Bills left at the unpaid Bills card rows, Streaming and the quarterly insurance", () => {
    expect(unpaid).toBe(46_599);
    expect(billsLeftCents(snapshot, month, DEMO_TODAY)).toBe(unpaid);
    expect(billsView(snapshot, month, DEMO_TODAY, { whole: false }).leftCents).toBe(unpaid);
  });

  it("projects the same unpaid bills", () => {
    const projected = total(
      dueBills(snapshot, DEMO_TODAY, monthEnd(month))
        .filter((b) => monthOf(b.date) === month)
        .map((b) => b.amountCents),
    );
    expect(projected).toBe(unpaid);
  });

  it("puts the same unpaid bills on the calendar", () => {
    expect(calendarView(snapshot, month, DEMO_TODAY, { whole: false }).futureBillCents).toBe(
      unpaid,
    );
  });
});

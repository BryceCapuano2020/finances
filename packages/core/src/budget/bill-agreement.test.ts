import { describe, expect, it } from "vitest";
import { monthEnd, monthOf } from "../dates.ts";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { calendarView } from "../views/spending.ts";
import { billRows } from "./bills.ts";
import { dueBills } from "./calendar.ts";

const snapshot = demoSnapshot();
const month = monthOf(DEMO_TODAY);
const total = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("bills agree", () => {
  const unpaid = total(
    billRows(snapshot, month, DEMO_TODAY)
      .filter((r) => r.paidCents === null)
      .map((r) => r.planCents),
  );

  it("projects the unpaid bill rows", () => {
    const projected = total(
      dueBills(snapshot, DEMO_TODAY, monthEnd(month))
        .filter((b) => monthOf(b.date) === month)
        .map((b) => b.amountCents),
    );
    expect(projected).toBe(unpaid);
  });

  it("puts the unpaid bill rows on the calendar", () => {
    expect(calendarView(snapshot, month, DEMO_TODAY, { whole: false }).futureBillCents).toBe(
      unpaid,
    );
  });
});

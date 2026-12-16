import { describe, expect, it } from "vitest";
import { monthEnd, monthOf } from "../dates.ts";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { billsView } from "../views/bills.ts";
import { calendarView } from "../views/spending.ts";
import { billCardRows, billRows, billsLeftCents } from "./bills.ts";
import { dueBills } from "./calendar.ts";

const snapshot = demoSnapshot();
const month = monthOf(DEMO_TODAY);
const total = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("bills agree (owner decision 2026-12-15: Bills left counts only the Bills card)", () => {
  const unpaidOf = (rows: ReturnType<typeof billRows>) =>
    total(rows.filter((r) => r.paidCents === null).map((r) => r.planCents));
  const unpaid = unpaidOf(billRows(snapshot, month, DEMO_TODAY));
  const cardUnpaid = unpaidOf(billCardRows(snapshot, month, DEMO_TODAY));

  it("leaves Bills left at the unpaid Bills card rows, Streaming only in the demo month", () => {
    expect(cardUnpaid).toBe(1600);
    expect(billsLeftCents(snapshot, month, DEMO_TODAY)).toBe(cardUnpaid);
    expect(billsView(snapshot, month, DEMO_TODAY, { whole: false }).leftCents).toBe(cardUnpaid);
    expect(unpaid).toBeGreaterThan(cardUnpaid);
  });

  it("projects every unpaid bill, fixed or not", () => {
    const projected = total(
      dueBills(snapshot, DEMO_TODAY, monthEnd(month))
        .filter((b) => monthOf(b.date) === month)
        .map((b) => b.amountCents),
    );
    expect(projected).toBe(unpaid);
  });

  it("puts every unpaid bill on the calendar, fixed or not", () => {
    expect(calendarView(snapshot, month, DEMO_TODAY, { whole: false }).futureBillCents).toBe(
      unpaid,
    );
  });
});

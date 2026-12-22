import { describe, expect, it } from "vitest";
import { headlineFigures } from "../figures/headline.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billsView } from "../views/bills.ts";
import { billDues } from "./bill-schedule.ts";
import { billsLeftCents, billsPaid, extraBills } from "./bills.ts";
import { dueBills } from "./calendar.ts";
import { ledger } from "./fixtures.ts";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
const snapshotWith = (payments: ReturnType<typeof tx>[]) =>
  ledger({
    asOf: day(15),
    categories: [
      category({ id: "rent", variability: "fixed" }),
      category({ id: "insurance", variability: "non_monthly" }),
    ],
    budget: [
      line({ categoryId: "rent", plannedCents: 150000 }),
      line({ categoryId: "insurance", plannedCents: 45000 }),
    ],
    recurring: [
      stream({
        id: "s1",
        categoryId: "rent",
        merchant: "Landlord",
        amountCents: -140000,
        lastDate: "2026-11-01",
        nextDate: day(1),
      }),
      stream({
        id: "s2",
        categoryId: "insurance",
        merchant: "Acme",
        amountCents: -45000,
        lastDate: "2026-11-20",
        nextDate: day(20),
      }),
    ],
    transactions: payments,
  });

const rentPaid = (cents: number, date: number) =>
  tx({
    id: `r${cents}${date}`,
    categoryId: "rent",
    merchant: "Landlord",
    amountCents: -cents,
    date: day(date),
  });

describe("old bill helpers follow the bill view", () => {
  it.each([
    ["on time", rentPaid(150000, 1)],
    ["over 25%", rentPaid(449500, 3)],
    ["more than 7 days late", rentPaid(150000, 14)],
  ])("a payment %s", (_, payment) => {
    const snapshot = snapshotWith([payment]);
    const view = billsView(snapshot, "2026-12", day(15), { whole: false });
    expect(billsPaid(snapshot, "2026-12", day(15)).paidCents).toBe(view.paidCents);
    expect(billsLeftCents(snapshot, "2026-12", day(15))).toBe(view.leftCents);
    expect(headlineFigures(snapshot, day(15)).billsPaidCents).toBe(view.paidCents);
  });

  it("takes Left from the plan and counts only the Bills card (owner decision 2026-12-15)", () => {
    expect(billsLeftCents(snapshotWith([]), "2026-12", day(15))).toBe(150000);
  });

  it("extra bills split paid and due the same way", () => {
    const snapshot = snapshotWith([]);
    expect(extraBills(snapshot, "2026-12", day(15)).get("insurance")).toEqual({
      paidCents: 0,
      dueCents: 45000,
    });
  });

  it("counts a bill as unpaid when the payment is over 25% off or a week late", () => {
    for (const payment of [rentPaid(449500, 2), rentPaid(150000, 14)]) {
      const due = dueBills(snapshotWith([payment]), day(15), "2026-12-31").filter(
        (b) => b.categoryId === "rent",
      );
      expect(due.length).toBeGreaterThan(0);
    }
  });
});

describe("two streams in one category", () => {
  const subscriptions = (second: Partial<ReturnType<typeof stream>>) =>
    ledger({
      asOf: "2030-03-01",
      categories: [category({ id: "subs", variability: "fixed" })],
      recurring: [
        stream({
          id: "o1",
          categoryId: "subs",
          merchant: "Orbit Cloud",
          amountCents: -799,
          lastDate: "2030-02-04",
          nextDate: "2030-03-04",
        }),
        stream({
          id: "o2",
          categoryId: "subs",
          merchant: "Orbit Cloud Plus",
          amountCents: -1499,
          lastDate: "2030-02-20",
          nextDate: "2030-03-20",
          ...second,
        }),
      ],
    });

  it("sums both amounts, uses the earliest date and lists both merchants", () => {
    expect(billDues(subscriptions({}), "2030-03", "2030-03-01").get("subs")).toEqual({
      date: "2030-03-04",
      streamCents: 2298,
      merchants: ["orbit cloud", "orbit cloud plus"],
    });
  });

  it("skips a stream that is not due in the month", () => {
    const second = {
      cadence: "quarterly" as const,
      lastDate: "2030-02-20",
      nextDate: "2030-05-20",
    };
    expect(billDues(subscriptions(second), "2030-03", "2030-03-01").get("subs")).toEqual({
      date: "2030-03-04",
      streamCents: 799,
      merchants: ["orbit cloud"],
    });
  });
});

import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { account, category, line, stream, tx } from "../insights/testkit.ts";
import { periodOf } from "../period/period.ts";
import { billsView } from "./bills.ts";
import { overviewStrip, reviewBadge } from "./overview.ts";

const TODAY = "2026-12-12";
const month = periodOf("month", TODAY);

const snapshot = ledger({
  accounts: [account({ id: "a1", balanceCents: 50_000 })],
  categories: [
    category({ id: "dining", variability: "flexible" }),
    category({ id: "rent", variability: "fixed" }),
  ],
  // Rent spending is not flexible, so it must not move the bar.
  transactions: [spend("s1", "2026-12-02", 3000), spend("r1", "2026-12-01", 150_000, "rent")],
  budget: [line({ categoryId: "dining", plannedCents: 10_000 })],
});
const withBill = ledger({
  ...snapshot,
  budget: [
    line({ categoryId: "dining", plannedCents: 10_000 }),
    line({ categoryId: "rent", plannedCents: 150_000 }),
  ],
  recurring: [
    stream({
      id: "s1",
      categoryId: "rent",
      merchant: "Landlord",
      amountCents: -150_000,
      lastDate: "2026-11-20",
      nextDate: "2026-12-20",
    }),
  ],
});

describe("overviewStrip flexible block", () => {
  it("shows plan, left, the share of the plan and the days to go for the current month", () => {
    const flexible = overviewStrip(snapshot, month, TODAY).flexible;
    expect(flexible).toMatchObject({
      planCents: 10_000,
      ofLabel: "of $100",
      leftLabel: "$70 to spend",
      daysLabel: "19 days to go",
      over: false,
    });
    expect(flexible?.usedFraction).toBeCloseTo(0.3);
    expect(flexible?.monthFraction).toBeCloseTo(12 / 31);
  });

  it("says 1 day to go in the singular", () => {
    const strip = overviewStrip(snapshot, periodOf("month", "2026-12-30"), "2026-12-30");
    expect(strip.flexible?.daysLabel).toBe("1 day to go");
  });

  it("says over when spent is above the plan, and the bar is full", () => {
    const over = ledger({ ...snapshot, transactions: [spend("big", "2026-12-03", 15_000)] });
    const flexible = overviewStrip(over, month, TODAY).flexible;
    expect(flexible).toMatchObject({ leftLabel: "$50 over", over: true, usedFraction: 1 });
  });

  it("shows cents under a dollar so a small overage never reads $0 over", () => {
    const over = ledger({ ...snapshot, transactions: [spend("big", "2026-12-03", 10_050)] });
    expect(overviewStrip(over, month, TODAY, { whole: false }).flexible?.leftLabel).toBe(
      "$0.50 over",
    );
  });

  it("has only the spent figure when there is no plan", () => {
    const none = ledger({ ...snapshot, budget: [] });
    expect(overviewStrip(none, month, TODAY).flexible).toMatchObject({
      planCents: null,
      ofLabel: null,
      usedFraction: null,
      leftLabel: null,
      over: false,
    });
  });

  it("keeps the bar empty, not negative, when refunds make spent negative", () => {
    const refund = ledger({
      ...snapshot,
      transactions: [tx({ id: "r", date: "2026-12-03", amountCents: 4000, categoryId: "dining" })],
    });
    const flexible = overviewStrip(refund, month, TODAY).flexible;
    expect(flexible?.usedFraction).toBe(0);
    expect(flexible?.leftLabel).toBe("$140 to spend");
  });

  it("has no tick and no days for a past month, but keeps the final left", () => {
    const past = ledger({
      ...snapshot,
      transactions: [spend("n1", "2026-11-04", 5000)],
      budget: [line({ categoryId: "dining", month: "2026-11", plannedCents: 8000 })],
    });
    const flexible = overviewStrip(past, periodOf("month", "2026-11-15"), TODAY).flexible;
    expect(flexible).toMatchObject({
      leftLabel: "$30 to spend",
      monthFraction: null,
      daysLabel: null,
    });
  });

  it("has no tick and no days for an upcoming month", () => {
    const next = overviewStrip(snapshot, periodOf("month", "2027-01-15"), TODAY).flexible;
    expect(next).toMatchObject({ monthFraction: null, daysLabel: null });
  });

  it("is absent for Day, Week and Year", () => {
    for (const kind of ["day", "week", "year"] as const)
      expect(overviewStrip(snapshot, periodOf(kind, TODAY), TODAY).flexible).toBeNull();
  });
});

describe("overviewStrip bills block", () => {
  it("uses the bills figure and names the next unpaid bill", () => {
    const bills = overviewStrip(withBill, month, TODAY).bills;
    expect(bills?.leftCents).toBe(billsView(withBill, "2026-12", TODAY).leftCents);
    expect(bills?.nextLabel).toBe("Next: rent, Dec 20");
  });

  it("is hidden with no unpaid bills", () => {
    expect(overviewStrip(snapshot, month, TODAY).bills).toBeNull();
  });

  it("is hidden for a past month and for Day, Week and Year", () => {
    expect(overviewStrip(withBill, periodOf("month", "2026-11-15"), TODAY).bills).toBeNull();
    for (const kind of ["day", "week", "year"] as const)
      expect(overviewStrip(withBill, periodOf(kind, TODAY), TODAY).bills).toBeNull();
  });

  it("stays for an upcoming month", () => {
    const next = periodOf("month", "2027-01-15");
    expect(overviewStrip(withBill, next, TODAY).bills?.leftCents).toBe(
      billsView(withBill, "2027-01", TODAY).leftCents,
    );
  });
});

describe("overviewStrip review count", () => {
  it("counts the queue and caps the label at 99+", () => {
    expect(overviewStrip(snapshot, month, TODAY)).toMatchObject({
      reviewCount: 0,
      reviewLabel: null,
    });
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        tx({ id: `u${i}`, date: "2026-12-02", amountCents: -500 - i, reviewed: false }),
      );
    const label = (n: number) =>
      overviewStrip(ledger({ transactions: rows(n) }), month, TODAY).reviewLabel;
    expect(label(1)).toBe("1");
    expect(label(99)).toBe("99");
    expect(label(100)).toBe("99+");
    expect(reviewBadge(0)).toBeNull();
    expect(reviewBadge(7)).toBe("7");
  });
});

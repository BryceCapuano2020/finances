import { describe, expect, it } from "vitest";
import { billMatches } from "../budget/bill-match.ts";
import { ledger } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billsView } from "./bills.ts";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

describe("billMatches", () => {
  const plan = (cents: number, due: number, paid: number, paidOn: number, merchant = "Shop") =>
    billMatches({
      planCents: cents,
      dueDate: day(due),
      payment: tx({ id: "p", amountCents: -paid, date: day(paidOn), merchant }),
      sameCategory: true,
      streamMerchants: [],
    });

  it.each([
    [150000, 1, 150000, 1, true],
    [150000, 1, 449500, 3, false],
    [10000, 9, 8700, 9, true],
    [13000, 3, 13000, 20, false],
    [10000, 10, 12500, 10, true],
    [10000, 10, 12501, 10, false],
    [10000, 10, 10000, 17, true],
    [10000, 10, 10000, 3, true],
    [10000, 10, 10000, 18, false],
  ])("plan %i due %i, paid %i on %i is %s", (cents, due, paid, paidOn, expected) => {
    expect(plan(cents, due, paid, paidOn)).toBe(expected);
  });

  it("needs the same merchant or category", () => {
    const payment = tx({ id: "p", amountCents: -10000, date: day(5), merchant: "Other" });
    const base = { planCents: 10000, dueDate: day(5), payment, streamMerchants: ["acme"] };
    expect(billMatches({ ...base, sameCategory: false })).toBe(false);
    expect(billMatches({ ...base, sameCategory: true })).toBe(true);
    const named = { ...payment, merchant: "ACME" };
    expect(billMatches({ ...base, payment: named, sameCategory: false })).toBe(true);
  });
});

const bills = [
  category({ id: "insurance", variability: "fixed" }),
  category({ id: "rent", variability: "fixed" }),
];
const base = (plans: Record<string, number>, payments: ReturnType<typeof tx>[]) =>
  ledger({
    asOf: day(15),
    categories: bills,
    budget: Object.entries(plans).map(([categoryId, plannedCents]) =>
      line({ categoryId, plannedCents }),
    ),
    recurring: [
      stream({
        id: "s1",
        categoryId: "insurance",
        merchant: "Acme",
        amountCents: -45000,
        lastDate: "2026-11-09",
        nextDate: day(9),
      }),
      stream({
        id: "s2",
        categoryId: "rent",
        merchant: "Landlord",
        amountCents: -150000,
        lastDate: "2026-11-01",
        nextDate: day(1),
      }),
    ],
    transactions: payments,
  });

describe("billsView", () => {
  it("shows the paid amount on a paid row and the plan on an unpaid row", () => {
    const view = billsView(
      base({ insurance: 10000, rent: 150000 }, [
        tx({
          id: "r",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -150000,
          date: day(1),
        }),
      ]),
      "2026-12",
      day(15),
    );
    const rent = view.rows.find((r) => r.categoryId === "rent");
    const insurance = view.rows.find((r) => r.categoryId === "insurance");
    expect(rent).toMatchObject({ paid: true, shownCents: 150000 });
    expect(insurance).toMatchObject({ paid: false, shownCents: 10000, editPlanCents: 10000 });
  });

  it("follows an edited plan on an unpaid row", () => {
    const edited = billsView(base({ insurance: 123400 }, []), "2026-12", day(15));
    expect(edited.rows.find((r) => r.categoryId === "insurance")).toMatchObject({
      paid: false,
      shownCents: 123400,
      editPlanCents: 123400,
    });
    expect(edited.leftCents).toBe(123400 + 150000);
  });

  it("totals paid rows and the plans of unpaid rows", () => {
    const view = billsView(
      base({ insurance: 10000, rent: 150000 }, [
        tx({
          id: "r",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -149000,
          date: day(2),
        }),
      ]),
      "2026-12",
      day(15),
    );
    expect(view.paidCents).toBe(149000);
    expect(view.leftCents).toBe(10000);
  });

  it("counts a late or oversized charge in the category as paying", () => {
    const view = billsView(
      base({ insurance: 13000 }, [
        tx({ id: "late", categoryId: "insurance", amountCents: -13000, date: day(20) }),
      ]),
      "2026-12",
      day(25),
    );
    expect(view.rows.find((r) => r.categoryId === "insurance")?.paid).toBe(true);
    expect(view.paidCents).toBe(13000);
  });

  it("counts both charges of a bill paid twice", () => {
    const view = billsView(
      base({ rent: 150000 }, [
        tx({ id: "a", categoryId: "rent", amountCents: -150000, date: day(1) }),
        tx({ id: "b", categoryId: "rent", amountCents: -150000, date: day(2) }),
      ]),
      "2026-12",
      day(15),
    );
    expect(view.paidCents).toBe(300000);
  });
});

describe("billsView total", () => {
  it("rounds the exact sum of paid and left once", () => {
    const view = billsView(
      base({ insurance: 10050, rent: 10000 }, [
        tx({ id: "r", categoryId: "rent", merchant: "Landlord", amountCents: -8750, date: day(1) }),
      ]),
      "2026-12",
      day(15),
    );
    expect(view.paidCents).toBe(8800);
    expect(view.leftCents).toBe(10000);
    expect(view.totalCents).toBe(18800);
  });
});

describe("billsView with a fixed category that has no due date", () => {
  const snapshot = ledger({
    asOf: "2026-12-10",
    categories: [
      category({ id: "rent", variability: "fixed" }),
      category({ id: "power", variability: "fixed" }),
    ],
    budget: [
      line({ categoryId: "rent", plannedCents: 150000 }),
      line({ categoryId: "power", plannedCents: 10000 }),
    ],
    recurring: [
      stream({
        id: "s1",
        categoryId: "rent",
        merchant: "Landlord",
        amountCents: -150000,
        lastDate: "2026-11-01",
        nextDate: "2026-12-01",
      }),
    ],
  });

  it("counts its unpaid plan in Bills left and the total", () => {
    const view = billsView(snapshot, "2026-12", "2026-12-10");
    expect(view.leftCents).toBe(160000);
    expect(view.totalCents).toBe(view.paidCents + view.leftCents);
  });
});

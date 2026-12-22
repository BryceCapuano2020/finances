import { describe, expect, it } from "vitest";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billsView } from "../views/bills.ts";
import { cashFlowViews } from "../views/cash-flow.ts";
import { planView } from "../views/plan.ts";
import { calendarView } from "../views/spending.ts";
import { billRows } from "./bills.ts";
import { ledger } from "./fixtures.ts";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
const base = (plan: number | null, payments: ReturnType<typeof tx>[] = []) =>
  ledger({
    asOf: day(15),
    categories: [category({ id: "ins", name: "Insurance", variability: "fixed" })],
    budget: plan === null ? [] : [line({ categoryId: "ins", plannedCents: plan })],
    recurring: [
      stream({
        id: "s",
        categoryId: "ins",
        merchant: "Acme",
        amountCents: -45000,
        lastDate: "2026-11-20",
        nextDate: day(20),
      }),
    ],
    transactions: payments,
  });

describe("a bill is never hidden for a zero plan", () => {
  it.each([[0], [null]])("plan %s uses the stream amount", (plan) => {
    const snapshot = base(plan);
    expect(billRows(snapshot, "2026-12", day(15)).map((r) => r.planCents)).toEqual([45000]);
    expect(billsView(snapshot, "2026-12", day(15)).leftCents).toBe(45000);
    const days = calendarView(snapshot, "2026-12", day(15), { whole: false });
    expect(days.days.find((d) => d.date === day(20))?.futureBillCents).toBe(45000);
    const projected = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", day(15)).projected;
    expect(projected.nodes.find((n) => n.categoryId === "ins")?.valueCents).toBe(45000);
  });

  it("matches a payment against the stream amount when the plan is 0", () => {
    const paid = tx({
      id: "p",
      categoryId: "ins",
      merchant: "Acme",
      amountCents: -44000,
      date: day(20),
    });
    const view = billsView(base(0, [paid]), "2026-12", day(21));
    expect(view.rows[0]).toMatchObject({ paid: true, shownCents: 44000 });
  });

  it("keeps the entry's amount as what is owed when the plan differs", () => {
    expect(billRows(base(30000), "2026-12", day(15))[0]).toMatchObject({
      planCents: 45000,
      lineCents: 30000,
    });
  });
});

describe("the edit value is the real budget line", () => {
  it("is 0 for a line of 0 while the amount uses the entry", () => {
    const snapshot = base(0);
    const row = billsView(snapshot, "2026-12", day(15)).rows[0];
    expect(row).toMatchObject({ shownCents: 45000, editPlanCents: 0 });
    const fixed = planView(snapshot, "2026-12", { today: day(15) }).sections.find(
      (s) => s.key === "fixed",
    );
    expect(fixed?.rows[0]).toMatchObject({ planCents: 45000, editPlanCents: 0 });
  });

  it("is the line when it is above 0, even once paid", () => {
    const paid = tx({
      id: "p",
      categoryId: "ins",
      merchant: "Acme",
      amountCents: -44000,
      date: day(20),
    });
    const snapshot = base(30000, [paid]);
    expect(billsView(snapshot, "2026-12", day(21)).rows[0]).toMatchObject({ editPlanCents: 30000 });
    const fixed = planView(snapshot, "2026-12", { today: day(21) }).sections.find(
      (s) => s.key === "fixed",
    );
    expect(fixed?.rows[0]).toMatchObject({ planCents: 45000, editPlanCents: 30000 });
  });
});

describe("a month with no budget lines", () => {
  it("edits each bill at its stream amount, and the total equals Bills left", () => {
    const snapshot = base(null);
    const view = billsView(snapshot, "2027-01", day(15));
    expect(view.rows[0]).toMatchObject({ shownCents: 45000, editPlanCents: 45000 });
    const fixed = planView(snapshot, "2027-01", { today: day(15) }).sections.find(
      (s) => s.key === "fixed",
    );
    expect(fixed?.rows[0]).toMatchObject({ planCents: 0, editPlanCents: 45000 });
    expect(view.totalCents).toBe(view.leftCents);
  });
});

describe("Bills with a $0 plan or no budget line, shown in whole dollars", () => {
  const many = () =>
    ledger({
      asOf: day(15),
      categories: [
        category({ id: "zero", name: "Zero", variability: "fixed" }),
        category({ id: "none", name: "None", variability: "fixed" }),
        category({ id: "rent", name: "Rent", variability: "fixed" }),
      ],
      budget: [
        line({ categoryId: "zero", plannedCents: 0 }),
        line({ categoryId: "rent", plannedCents: 100050 }),
      ],
      recurring: [
        stream({
          id: "z",
          categoryId: "zero",
          merchant: "Z",
          amountCents: -2050,
          lastDate: "2026-11-18",
          nextDate: day(18),
        }),
        stream({
          id: "n",
          categoryId: "none",
          merchant: "N",
          amountCents: -4950,
          lastDate: "2026-11-22",
          nextDate: day(22),
        }),
        stream({
          id: "r",
          categoryId: "rent",
          merchant: "R",
          amountCents: -100050,
          lastDate: "2026-11-01",
          nextDate: day(28),
        }),
      ],
    });

  it("lists every bill and counts each in the total", () => {
    const view = billsView(many(), "2026-12", day(15));
    expect(view.rows.map((r) => r.categoryId).sort()).toEqual(["none", "rent", "zero"]);
    expect(view.rows.every((r) => r.shownCents > 0)).toBe(true);
    expect(view.totalCents).toBe(view.rows.reduce((t, r) => t + r.shownCents, 0));
    expect(view.leftCents).toBe(view.totalCents);
  });

  it("shows each bill on the Plan fixed section too", () => {
    const fixed = planView(many(), "2026-12", { today: day(15) }).sections.find(
      (s) => s.key === "fixed",
    );
    expect(fixed?.rows.map((r) => r.id).sort()).toEqual(["none", "rent", "zero"]);
  });
});

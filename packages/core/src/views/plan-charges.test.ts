import { describe, expect, it } from "vitest";
import { billRows } from "../budget/bills.ts";
import { ledger, spend } from "../budget/fixtures.ts";
import { category, line, stream, tx } from "../insights/testkit.ts";
import { billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const today = "2026-12-15";
const month = "2026-12";
const power = category({ id: "power", variability: "fixed" });
const loan = category({ id: "loan", variability: "fixed" });
const fun = category({ id: "fun", variability: "flexible" });

const powerBill = stream({
  id: "s",
  categoryId: "power",
  merchant: "Power Co",
  amountCents: -5000,
  lastDate: "2026-11-23",
  nextDate: "2026-12-23",
});

const rows = (view: ReturnType<typeof planView>) => view.sections.flatMap((s) => s.rows);
const rowOf = (view: ReturnType<typeof planView>, id: string) =>
  rows(view).find((r) => r.id === id);

describe("a charge the bill matcher misses", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [power],
    budget: [line({ categoryId: "power", plannedCents: 5000 })],
    recurring: [powerBill],
    transactions: [spend("p", "2026-12-09", 2000, "power")],
  });

  it("is spent on the Budget row while the bill stays unpaid", () => {
    expect(billRows(snapshot, month, today)[0]?.paidCents).toBeNull();
    const view = planView(snapshot, month, { today });
    expect(rowOf(view, "power")?.spentCents).toBe(2000);
    expect(view.top.spentCents).toBe(2000);
  });

  it("does not count as paid in the card header while the row says unpaid", () => {
    const fixed = planView(snapshot, month, { today }).sections.find((s) => s.key === "fixed");
    expect(billsCardFigures(fixed, billsView(snapshot, month, today))).toEqual({
      paidCents: 0,
      totalCents: 5000,
    });
  });
});

describe("a bill paid from another category", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [power, fun],
    budget: [line({ categoryId: "power", plannedCents: 5000 })],
    recurring: [{ ...powerBill, nextDate: "2026-12-10" }],
    transactions: [
      tx({
        id: "m",
        categoryId: "fun",
        merchant: "Power Co",
        amountCents: -5000,
        date: "2026-12-09",
      }),
    ],
  });

  it("counts the charge once, and the bill stays paid in the card header", () => {
    const view = planView(snapshot, month, { today });
    expect(rowOf(view, "power")?.spentCents).toBe(0);
    expect(view.top.spentCents).toBe(5000);
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(billsCardFigures(fixed, billsView(snapshot, month, today))).toEqual({
      paidCents: 5000,
      totalCents: 5000,
    });
  });
});

describe("a fixed category with spending and no plan", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [loan],
    transactions: [spend("l", "2026-12-03", 25000, "loan")],
  });

  it("is in Unplanned and off the Bills card in a month with a budget", () => {
    const planned = {
      ...snapshot,
      categories: [loan, category({ id: "rent", variability: "fixed" })],
      budget: [line({ categoryId: "rent", plannedCents: 100 })],
    };
    const view = planView(planned, month, { today });
    const unplanned = view.sections.find((s) => s.key === "unplanned");
    expect(unplanned).toMatchObject({ plannedCents: 0, spentCents: 25000 });
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(billsCardFigures(fixed, billsView(planned, month, today))).toEqual({
      paidCents: 0,
      totalCents: 100,
    });
  });

  it("stays in Fixed and on the Bills card in a month with no budget", () => {
    const view = planView(snapshot, month, { today });
    expect(view.top.spentCents).toBe(25000);
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(billsCardFigures(fixed, billsView(snapshot, month, today))).toEqual({
      paidCents: 25000,
      totalCents: 25000,
    });
  });
});

describe("a turned off category", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [fun],
    transactions: [spend("f", "2026-12-03", 1200, "fun")],
    budgetSettings: { savingsTargetCents: 0, offCategoryIds: ["fun"], sinkingFunds: [] },
  });

  it.each([true, false])("keeps its spending in one row (averages %s)", (averages) => {
    const view = planView(snapshot, month, { today, averages });
    expect(rows(view)).toEqual([expect.objectContaining({ id: "turned_off", spentCents: 1200 })]);
    expect(view.top.spentCents).toBe(1200);
  });
});

const card = (snapshot: ReturnType<typeof ledger>) => {
  const fixed = planView(snapshot, month, { today }).sections.find((s) => s.key === "fixed");
  return billsCardFigures(fixed, billsView(snapshot, month, today));
};

describe("a refund in a planned fixed category", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [loan],
    budget: [line({ categoryId: "loan", plannedCents: 10000 })],
    transactions: [tx({ id: "r", categoryId: "loan", amountCents: 3000, date: "2026-12-03" })],
  });

  it("leaves the card and Bills left agreeing", () => {
    const { paidCents, totalCents } = card(snapshot);
    expect(totalCents - paidCents).toBe(billsView(snapshot, month, today).leftCents);
  });
});

describe("a fixed category with rollover and no plan", () => {
  const snapshot = ledger({
    asOf: today,
    categories: [category({ id: "loan", variability: "fixed", rollover: true })],
    budget: [
      line({ categoryId: "loan", month: "2026-11", plannedCents: 10000 }),
      line({ categoryId: "loan", month, plannedCents: 0 }),
    ],
    transactions: [spend("a", "2026-11-03", 100, "loan"), spend("b", "2026-12-03", 4000, "loan")],
  });

  it("counts its spending once, against the rollover", () => {
    expect(card(snapshot)).toEqual({ paidCents: 4000, totalCents: 9900 });
  });
});

describe("a bill paid by a charge filed under another fixed category", () => {
  const water = category({ id: "water", variability: "fixed" });
  const paying = tx({
    id: "m",
    categoryId: "loan",
    merchant: "Power Co",
    amountCents: -5000,
    date: "2026-12-09",
  });
  const paid = (
    budget: ReturnType<typeof line>[],
    others: ReturnType<typeof tx>[] = [],
    categories = [power, loan],
  ) =>
    card(
      ledger({
        asOf: today,
        categories,
        budget: [line({ categoryId: "power", plannedCents: 5000 }), ...budget],
        recurring: [{ ...powerBill, nextDate: "2026-12-10" }],
        transactions: [paying, ...others],
      }),
    );

  it("counts the charge once when that category has no plan", () => {
    expect(paid([])).toEqual({ paidCents: 5000, totalCents: 5000 });
  });

  it("leaves that category's own unplanned charge off the card", () => {
    expect(paid([], [spend("o", "2026-12-03", 2500, "loan")])).toEqual({
      paidCents: 5000,
      totalCents: 5000,
    });
  });

  it("counts it once beside an unpaid plan", () => {
    const beside = paid(
      [line({ categoryId: "water", plannedCents: 3000 })],
      [],
      [power, loan, water],
    );
    expect(beside).toEqual({ paidCents: 5000, totalCents: 8000 });
  });

  it("does not count it against that category's own plan", () => {
    expect(paid([line({ categoryId: "loan", plannedCents: 10000 })])).toEqual({
      paidCents: 5000,
      totalCents: 15000,
    });
  });
});

describe("a marked bill paid by a charge in a fixed category", () => {
  const gym = category({ id: "gym", variability: "flexible" });
  const snapshot = ledger({
    asOf: today,
    categories: [loan, gym],
    recurring: [
      stream({
        id: "g",
        categoryId: "gym",
        merchant: "Gym Co",
        amountCents: -4000,
        lastDate: "2026-11-10",
        nextDate: "2026-12-10",
        confirmed: true,
      }),
    ],
    transactions: [
      tx({
        id: "p",
        categoryId: "loan",
        merchant: "Gym Co",
        amountCents: -4000,
        date: "2026-12-09",
      }),
    ],
  });

  it("counts the charge once", () => {
    expect(card(snapshot)).toEqual({ paidCents: 4000, totalCents: 4000 });
  });
});

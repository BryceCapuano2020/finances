import { describe, expect, it } from "vitest";
import { category, emptySnapshot, line, tx, withSnapshot } from "../insights/testkit.ts";
import { budgetFor } from "./for-month.ts";

const dining = category({ id: "dining", rollover: true });
const rent = category({ id: "rent", rollover: false });

const spend = (id: string, date: string, cents: number, categoryId = "dining") =>
  tx({ id, date, amountCents: -cents, categoryId });

describe("budgetFor", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(budgetFor(emptySnapshot(), "2026-12")).toEqual([]);
  });

  it("carries planned minus actual forward", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-10", categoryId: "dining", plannedCents: 10000 }),
        line({ month: "2026-11", categoryId: "dining", plannedCents: 10000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 10000 }),
      ],
      transactions: [spend("a", "2026-10-05", 14000), spend("b", "2026-11-05", 7000)],
    });
    expect(budgetFor(snapshot, "2026-10")[0]?.rolloverCents).toBe(0);
    expect(budgetFor(snapshot, "2026-11")[0]?.rolloverCents).toBe(-4000);
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(-1000);
  });

  it("rolls over with the same net spend the Spent column uses, credits included", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 100000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 100000 }),
      ],
      transactions: [
        tx({ id: "credit", date: "2026-11-02", amountCents: 500000, categoryId: "dining" }),
        spend("a", "2026-11-05", 20000),
        spend("b", "2026-11-06", 30000),
      ],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(550000);
  });

  it("returns only the requested month and keeps the planned amount", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 5000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 6000 }),
      ],
    });
    const lines = budgetFor(snapshot, "2026-12");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.plannedCents).toBe(6000);
  });

  it("gives zero to categories without rollover", () => {
    const snapshot = withSnapshot({
      categories: [rent],
      budget: [
        line({ month: "2026-11", categoryId: "rent", plannedCents: 100000 }),
        line({ month: "2026-12", categoryId: "rent", plannedCents: 100000 }),
      ],
      transactions: [spend("a", "2026-11-01", 10, "rent")],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(0);
  });

  it("starts at the earliest budget month in the snapshot", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 5000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 5000 }),
      ],
      transactions: [spend("old", "2026-06-01", 99999)],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(5000);
  });

  it("counts a month without a line as zero planned", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-10", categoryId: "dining", plannedCents: 5000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 5000 }),
        line({ month: "2026-11", categoryId: "rent", plannedCents: 1 }),
      ],
      transactions: [spend("e", "2026-10-02", 0), spend("a", "2026-11-03", 2000)],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(3000);
  });

  it("counts refunds as money back", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 1000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 1000 }),
      ],
      transactions: [
        spend("a", "2026-11-01", 800),
        tx({ id: "r", date: "2026-11-02", amountCents: 500, categoryId: "dining" }),
      ],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(700);
  });

  it("treats the stored rollover on the earliest line as the opening balance", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-10", categoryId: "dining", plannedCents: 10000, rolloverCents: 2500 }),
        line({ month: "2026-11", categoryId: "dining", plannedCents: 10000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 10000 }),
      ],
      transactions: [spend("a", "2026-10-05", 4000), spend("b", "2026-11-05", 12000)],
    });
    expect(budgetFor(snapshot, "2026-10")[0]?.rolloverCents).toBe(2500);
    expect(budgetFor(snapshot, "2026-11")[0]?.rolloverCents).toBe(8500);
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(6500);
  });

  it("ignores stored rollover on later lines", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 1000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 1000, rolloverCents: 99999 }),
      ],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(1000);
  });

  it("keeps zero for categories without rollover even with an opening balance", () => {
    const snapshot = withSnapshot({
      categories: [rent],
      budget: [line({ month: "2026-12", categoryId: "rent", rolloverCents: 5000 })],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(0);
  });

  it("ignores pending transactions", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 5000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 5000 }),
      ],
      transactions: [
        tx({
          id: "p",
          date: "2026-11-02",
          amountCents: -4000,
          categoryId: "dining",
          pending: true,
        }),
      ],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(5000);
  });

  it("ignores categories that are not expenses", () => {
    const snapshot = withSnapshot({
      categories: [category({ id: "pay", kind: "income", rollover: true })],
      budget: [
        line({ month: "2026-11", categoryId: "pay", plannedCents: 5000 }),
        line({ month: "2026-12", categoryId: "pay", plannedCents: 5000 }),
      ],
      transactions: [tx({ id: "i", date: "2026-11-02", amountCents: 900000, categoryId: "pay" })],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(5000);
  });

  it("keeps the opening balance across months before the transactions begin", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-01", categoryId: "dining", plannedCents: 10000, rolloverCents: 2000 }),
        ...["02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) =>
          line({ month: `2026-${m}`, categoryId: "dining", plannedCents: 10000 }),
        ),
      ],
      transactions: [spend("a", "2026-11-05", 4000)],
    });
    expect(budgetFor(snapshot, "2026-11")[0]?.rolloverCents).toBe(2000);
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(8000);
  });
});

describe("budgetFor rollover and the open month", () => {
  const snapshot = withSnapshot({
    asOf: "2026-12-10",
    categories: [dining],
    budget: ["2026-10", "2026-11", "2026-12", "2027-01"].map((month) =>
      line({ month, categoryId: "dining", plannedCents: 10000 }),
    ),
    transactions: [spend("a", "2026-11-05", 4000), spend("b", "2026-12-05", 9000)],
  });

  it("rolls only closed months into the open and later months", () => {
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(10000 - 4000);
    expect(budgetFor(snapshot, "2027-01")[0]?.rolloverCents).toBe(10000 - 4000);
  });

  const debtCase = (
    name: string,
    plans: Array<[string, number]>,
    spent: Array<[string, number]>,
    month: string,
    expected: number,
  ) =>
    it(name, () => {
      const snapshot = withSnapshot({
        categories: [dining],
        budget: plans.map(([m, cents]) =>
          line({ month: m, categoryId: "dining", plannedCents: cents }),
        ),
        transactions: spent.map(([date, cents], i) => spend(`s${i}`, date, cents)),
      });
      expect(budgetFor(snapshot, month)[0]?.rolloverCents).toBe(expected);
    });

  debtCase(
    "caps debt at one month's plan",
    [
      ["2026-11", 10000],
      ["2026-12", 10000],
    ],
    [["2026-11-05", 40000]],
    "2026-12",
    -10000,
  );
  debtCase(
    "caps debt again after two bad months in a row",
    [
      ["2026-10", 10000],
      ["2026-11", 10000],
      ["2026-12", 10000],
    ],
    [
      ["2026-10-05", 40000],
      ["2026-11-05", 40000],
    ],
    "2026-12",
    -10000,
  );
  debtCase(
    "keeps debt smaller than one month's plan whole",
    [
      ["2026-11", 10000],
      ["2026-12", 10000],
    ],
    [["2026-11-05", 15000]],
    "2026-12",
    -5000,
  );
  debtCase(
    "caps debt through months with no plan at the last plan",
    [
      ["2026-10", 10000],
      ["2026-12", 20000],
    ],
    [
      ["2026-10-05", 90000],
      ["2026-11-05", 90000],
    ],
    "2026-12",
    -10000,
  );

  it("leaves positive rollover uncapped", () => {
    const snapshot = withSnapshot({
      categories: [dining],
      budget: [
        line({ month: "2026-11", categoryId: "dining", plannedCents: 10000 }),
        line({ month: "2026-12", categoryId: "dining", plannedCents: 10000 }),
      ],
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(10000);
  });
});

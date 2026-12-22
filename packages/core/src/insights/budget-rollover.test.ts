import { describe, expect, it } from "vitest";
import { budgetFor } from "../budget/for-month.ts";
import { compoundingRollover } from "./budget-rollover.ts";
import { account, category, emptySnapshot, line, tx, withSnapshot } from "./testkit.ts";

const PLAN = 100000;

const planAndSpend = (
  months: string[],
  spent: Record<string, number>,
  { rollover = true }: { rollover?: boolean } = {},
) =>
  withSnapshot({
    accounts: [account({ id: "a1" })],
    categories: [category({ id: "dining", name: "Dining", rollover })],
    budget: months.map((month) => line({ month, categoryId: "dining", plannedCents: PLAN })),
    transactions: Object.entries(spent).map(([month, cents]) =>
      tx({ id: month, date: `${month}-10`, amountCents: -cents, categoryId: "dining" }),
    ),
  });

describe("compoundingRollover", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(compoundingRollover(emptySnapshot())).toEqual([]);
  });

  it("flags a rollover that Plan shows growing more negative two months in a row", () => {
    const snapshot = planAndSpend(["2026-10", "2026-11", "2026-12"], {
      "2026-10": 105000,
      "2026-11": 109000,
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(-14000);
    const [insight] = compoundingRollover(snapshot);
    expect(insight?.key).toBe("budget_drift:rollover:dining:2026-12");
    expect(insight?.severity).toBe("warn");
    expect(insight?.label).toBe("Dining");
    expect(insight?.title).toContain("$140");
    expect(insight?.figures).toEqual([
      { label: "Rollover", cents: -14000 },
      { label: "Months growing", value: "2" },
      { label: "Last change", cents: -9000 },
    ]);
  });

  it("uses act when the last step is over $100", () => {
    const snapshot = planAndSpend(["2026-10", "2026-11", "2026-12"], {
      "2026-10": 105000,
      "2026-11": 120000,
    });
    expect(compoundingRollover(snapshot)[0]?.severity).toBe("act");
  });

  it("does not flag one month of growth", () => {
    const snapshot = planAndSpend(["2026-10", "2026-11", "2026-12"], {
      "2026-10": 100000,
      "2026-11": 105000,
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("does not flag a gap in the months", () => {
    const snapshot = planAndSpend(["2026-09", "2026-11", "2026-12"], {
      "2026-09": 105000,
      "2026-10": 105000,
      "2026-11": 105000,
    });
    snapshot.budget.push(line({ month: "2026-10", categoryId: "rent", plannedCents: 1 }));
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("does not flag positive rollover", () => {
    const snapshot = planAndSpend(["2026-10", "2026-11", "2026-12"], {
      "2026-10": 50000,
      "2026-11": 60000,
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("counts a longer streak", () => {
    const snapshot = planAndSpend(["2026-09", "2026-10", "2026-11", "2026-12"], {
      "2026-09": 105000,
      "2026-10": 105000,
      "2026-11": 105000,
    });
    expect(compoundingRollover(snapshot)[0]?.figures[1]).toEqual({
      label: "Months growing",
      value: "3",
    });
  });

  it("ignores future months", () => {
    const snapshot = planAndSpend(["2026-12", "2027-01", "2027-02"], {
      "2026-12": 105000,
      "2027-01": 105000,
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("ignores a stored rollover when the category does not roll over", () => {
    const snapshot = planAndSpend(
      ["2026-10", "2026-11", "2026-12"],
      { "2026-10": 105000, "2026-11": 109000 },
      { rollover: false },
    );
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("ignores stored rollover figures and reads what Plan derives", () => {
    const snapshot = planAndSpend(["2026-10", "2026-11", "2026-12"], {
      "2026-10": 105000,
      "2026-11": 109000,
    });
    snapshot.budget = snapshot.budget.map((l) => ({ ...l, rolloverCents: 0 }));
    expect(compoundingRollover(snapshot)).toHaveLength(1);
  });

  it("starts accumulating at the first planned month, not at earlier spending", () => {
    const snapshot = planAndSpend(["2026-11", "2026-12"], {
      "2026-08": 300000,
      "2026-09": 300000,
      "2026-10": 300000,
      "2026-11": 105000,
    });
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(-5000);
  });

  it("starts at the first month with a plan when earlier lines are zero", () => {
    const snapshot = planAndSpend(["2026-11", "2026-12"], {
      "2026-09": 300000,
      "2026-10": 300000,
      "2026-11": 105000,
    });
    snapshot.budget = [
      line({ month: "2026-09", categoryId: "dining", plannedCents: 0 }),
      line({ month: "2026-10", categoryId: "dining", plannedCents: 0 }),
      ...snapshot.budget,
    ];
    expect(budgetFor(snapshot, "2026-12")[0]?.rolloverCents).toBe(-5000);
  });
});

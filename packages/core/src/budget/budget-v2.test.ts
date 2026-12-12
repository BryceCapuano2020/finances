import { describe, expect, it } from "vitest";
import { autoBudget } from "../autobudget/index.ts";
import type { Snapshot } from "../domain.ts";
import { cashFlow } from "../flows/index.ts";
import { line, stream } from "../insights/testkit.ts";
import { HALF_YEAR, income, ledger, monthly, spend } from "./fixtures.ts";
import {
  capStatus,
  categoryNormals,
  copyForward,
  monthSummary,
  savingsProgress,
  sinkingFunds,
  spendingPace,
  thirdPaycheck,
} from "./index.ts";

const settings = { savingsTargetCents: 100_000, cappedCategoryIds: ["dining"], sinkingFunds: [] };

describe("categoryNormals", () => {
  const history = monthly("dining", HALF_YEAR, [10000, 20000, 30000, 40000, 50000, 60000]);
  const normalOf = (snapshot: Snapshot, month: string) =>
    categoryNormals(snapshot, month).find((n) => n.categoryId === "dining");

  it("compares month to date with the 6 month median", () => {
    const snapshot = ledger({
      asOf: "2026-12-31",
      transactions: [...history, spend("now", "2026-12-05", 45000)],
    });
    expect(normalOf(snapshot, "2026-12")).toEqual({
      categoryId: "dining",
      normalCents: 35000,
      monthToDateCents: 45000,
      driftCents: 10000,
      driftPercent: 10000 / 35000,
    });
  });

  it("reports no drift before day 8 of the current month", () => {
    const snapshot = ledger({
      asOf: "2026-12-07",
      transactions: [...history, spend("now", "2026-12-05", 90000)],
    });
    expect(normalOf(snapshot, "2026-12")?.driftCents).toBeNull();
    expect(normalOf({ ...snapshot, asOf: "2026-12-08" }, "2026-12")?.driftCents).not.toBeNull();
  });

  it("prorates usual spend to the day and ignores gaps under the threshold", () => {
    const flat = monthly("dining", HALF_YEAR, [31000, 31000, 31000, 31000, 31000, 31000]);
    const over = ledger({
      asOf: "2026-12-10",
      transactions: [...flat, spend("n", "2026-12-05", 20000)],
    });
    expect(normalOf(over, "2026-12")?.driftCents).toBe(20000 - 10000);
    const near = ledger({
      asOf: "2026-12-10",
      transactions: [...flat, spend("n", "2026-12-05", 11500)],
    });
    expect(normalOf(near, "2026-12")?.driftCents).toBeNull();
  });

  it("applies the larger of 25 dollars and 15 percent", () => {
    const big = monthly("dining", HALF_YEAR, [310000, 310000, 310000, 310000, 310000, 310000]);
    const inside = ledger({
      asOf: "2026-12-10",
      transactions: [...big, spend("n", "2026-12-05", 110000)],
    });
    expect(normalOf(inside, "2026-12")?.driftCents).toBeNull();
    const outside = ledger({
      asOf: "2026-12-10",
      transactions: [...big, spend("n", "2026-12-05", 120000)],
    });
    expect(normalOf(outside, "2026-12")?.driftCents).toBe(20000);
  });

  it("uses the full usual amount for a past month", () => {
    const snapshot = ledger({
      asOf: "2026-12-20",
      transactions: [...history, spend("x", "2026-11-25", 100000)],
    });
    expect(normalOf(snapshot, "2026-11")?.driftCents).toBeGreaterThan(0);
  });

  it("nets refunds and ignores transfers", () => {
    const snapshot = ledger({
      transactions: [
        spend("a", "2026-11-03", 10000),
        { ...spend("r", "2026-11-04", 0), amountCents: 4000 },
        spend("t", "2026-11-05", 99999, "moves"),
      ],
    });
    const ids = categoryNormals(snapshot, "2026-12").map((n) => n.categoryId);
    expect(ids).not.toContain("moves");
    expect(
      categoryNormals(snapshot, "2026-12").find((n) => n.categoryId === "dining")?.normalCents,
    ).toBe(6000);
  });
});

describe("categoryNormals for fixed bills", () => {
  const history = monthly("rent", HALF_YEAR, [200000, 200000, 200000, 200000, 200000, 200000]);
  const normalOf = (snapshot: Snapshot) =>
    categoryNormals(snapshot, "2026-12").find((n) => n.categoryId === "rent");

  it("shows nothing until the bill posts", () => {
    const unpaid = ledger({ asOf: "2026-12-10", transactions: history });
    expect(normalOf(unpaid)?.driftCents).toBeNull();
  });

  it("compares a posted bill with the full month, not a prorated one", () => {
    const paid = ledger({
      asOf: "2026-12-10",
      transactions: [...history, spend("now", "2026-12-01", 200000, "rent")],
    });
    expect(normalOf(paid)?.driftCents).toBeNull();
    const higher = ledger({
      asOf: "2026-12-10",
      transactions: [...history, spend("now", "2026-12-01", 240000, "rent")],
    });
    expect(normalOf(higher)?.driftCents).toBe(40000);
  });
});

describe("categoryNormals with paybacks", () => {
  const paybacks = HALF_YEAR.map((m) => ({
    ...income(`pb-${m}`, `${m}-12`, 6000),
    categoryId: "pay",
  }));
  const links = HALF_YEAR.map((m) => ({
    id: `l-${m}`,
    chargeId: `dining-${m}`,
    paybackId: `pb-${m}`,
    confirmed: true,
  }));
  const transactions = [
    ...monthly("dining", HALF_YEAR, [10000, 10000, 10000, 10000, 10000, 10000]),
    ...paybacks,
  ];
  const normalOf = (snapshot: ReturnType<typeof ledger>) =>
    categoryNormals(snapshot, "2026-12").find((n) => n.categoryId === "dining")?.normalCents;

  it("lowers the median when confirmed paybacks fold into charges", () => {
    expect(normalOf(ledger({ transactions }))).toBe(10000);
    expect(normalOf(ledger({ transactions, paybackLinks: links }))).toBe(4000);
  });
});

describe("spendingPace", () => {
  const snapshot = ledger({
    transactions: [
      ...HALF_YEAR.map((m) => spend(`h-${m}`, `${m}-02`, 3000)),
      ...HALF_YEAR.map((m) => spend(`g-${m}`, `${m}-20`, 3000)),
      spend("c1", "2026-12-01", 5000),
      spend("c2", "2026-12-04", 1000),
    ],
  });

  it("builds cumulative current and average curves", () => {
    const pace = spendingPace(snapshot, "2026-12-04");
    expect(pace.current).toEqual([0, 5000, 5000, 5000, 6000]);
    expect(pace.average).toHaveLength(32);
    expect(pace.average[0]).toBe(0);
    expect(pace.average[4]).toBe(3000);
    expect(pace.average[31]).toBe(6000);
    expect(pace.deltaCents).toBe(3000);
  });

  it("leaves out transfers and transactions not counted as spending", () => {
    const mixed = ledger({
      transactions: [
        spend("a", "2026-12-01", 1000),
        spend("t", "2026-12-01", 9000, "moves"),
        { ...spend("x", "2026-12-02", 7000), countAsSpending: false },
      ],
    });
    expect(spendingPace(mixed, "2026-12-03").current).toEqual([0, 1000, 1000, 1000]);
  });

  it("floors a category with an unanswered big refund at zero unless it is marked as spending", () => {
    const deposit = { ...spend("d", "2026-12-02", 0), amountCents: 500000 };
    const base = [spend("a", "2026-12-01", 1000), deposit];
    expect(spendingPace(ledger({ transactions: base }), "2026-12-03").current).toEqual([
      0, 1000, 1000, 1000,
    ]);
    const counted = [spend("a", "2026-12-01", 1000), { ...deposit, countAsSpending: true }];
    expect(spendingPace(ledger({ transactions: counted }), "2026-12-03").current[3]).toBe(-499000);
    const past = [
      ...HALF_YEAR.map((m) => ({ ...deposit, id: `p-${m}`, date: `${m}-02` })),
      spend("a", "2026-12-01", 1000),
    ];
    expect(spendingPace(ledger({ transactions: past }), "2026-12-03").average[3]).toBe(0);
  });

  it("has no delta without history", () => {
    const fresh = ledger({ transactions: [spend("c", "2026-12-01", 100)] });
    expect(spendingPace(fresh, "2026-12-02").deltaCents).toBeNull();
  });
});

describe("savingsProgress", () => {
  it("is income minus expenses against the target", () => {
    const snapshot = ledger({
      transactions: [income("i", "2026-12-01", 500000), spend("s", "2026-12-02", 300000)],
    });
    expect(savingsProgress(snapshot, "2026-12", settings)).toEqual({
      incomeCents: 500000,
      expenseCents: 300000,
      savedCents: 200000,
      targetCents: 100000,
      rate: 0.4,
    });
  });

  it("has no rate without income", () => {
    expect(savingsProgress(ledger({}), "2026-12", settings).rate).toBeNull();
  });
});

describe("monthSummary", () => {
  const snapshot = ledger({
    transactions: [
      income("i", "2026-12-01", 500000),
      spend("s", "2026-12-02", 300000),
      spend("t", "2026-12-03", 80000, "moves"),
      { ...spend("u", "2026-12-04", 20000), categoryId: null },
    ],
  });

  it("drops transfers and counts uncategorized spending", () => {
    expect(monthSummary(snapshot, "2026-12")).toEqual({
      incomeCents: 500000,
      expenseCents: 320000,
      savedCents: 180000,
      savingsRate: 0.36,
    });
  });

  it("is the number behind both Budget saved and Cash flow net", () => {
    const flow = cashFlow(snapshot, "2026-12-01", "2026-12-31");
    const saved = savingsProgress(snapshot, "2026-12", settings);
    const summary = monthSummary(snapshot, "2026-12");
    expect(saved.savedCents).toBe(flow.netCents);
    expect(summary.savedCents).toBe(flow.netCents);
    expect(saved.rate).toBeCloseTo(flow.savingsRate);
  });
});

describe("capStatus", () => {
  it("reports only capped categories", () => {
    const snapshot = ledger({
      budget: [
        line({ categoryId: "dining", plannedCents: 20000 }),
        line({ categoryId: "rent", plannedCents: 100000 }),
      ],
      transactions: [spend("a", "2026-12-03", 25000), spend("b", "2026-12-03", 100000, "rent")],
    });
    expect(capStatus(snapshot, "2026-12", settings)).toEqual([
      {
        categoryId: "dining",
        plannedCents: 20000,
        spentCents: 25000,
        remainingCents: -5000,
        over: true,
      },
    ]);
  });
});

describe("sinkingFunds", () => {
  const fund = { categoryId: "insurance", targetCents: 120000, dueDate: "2027-04-15" };

  it("spreads the remainder over months until due", () => {
    const snapshot = ledger({
      budget: [
        line({ month: "2026-11", categoryId: "insurance", plannedCents: 10000 }),
        line({ month: "2026-12", categoryId: "insurance", plannedCents: 10000 }),
      ],
    });
    const [plan] = sinkingFunds(snapshot, "2026-12-11", { ...settings, sinkingFunds: [fund] });
    expect(plan).toEqual({
      categoryId: "insurance",
      targetCents: 120000,
      savedCents: 20000,
      nextDueDate: "2027-04-15",
      monthlySetAsideCents: 25000,
    });
  });

  it("rolls a past due date forward and sets aside at least one month", () => {
    const [plan] = sinkingFunds(ledger({}), "2026-12-11", {
      ...settings,
      sinkingFunds: [{ ...fund, dueDate: "2026-12-20" }],
    });
    expect(plan?.nextDueDate).toBe("2026-12-20");
    expect(plan?.monthlySetAsideCents).toBe(120000);
    const [later] = sinkingFunds(ledger({}), "2026-12-21", {
      ...settings,
      sinkingFunds: [{ ...fund, dueDate: "2026-12-20" }],
    });
    expect(later?.nextDueDate).toBe("2027-12-20");
  });

  it("ignores spending and planning before the last due date", () => {
    const snapshot = ledger({
      budget: [line({ month: "2026-03", categoryId: "insurance", plannedCents: 99999 })],
      transactions: [spend("x", "2026-06-02", 50000, "insurance")],
    });
    const [plan] = sinkingFunds(snapshot, "2026-12-11", { ...settings, sinkingFunds: [fund] });
    expect(plan?.savedCents).toBe(0);
  });
});

describe("thirdPaycheck", () => {
  it("returns null for an invalid month", () => {
    expect(thirdPaycheck(ledger({}), "2030-13")).toBeNull();
  });

  const paydays = [
    "2026-09-04",
    "2026-09-18",
    "2026-10-02",
    "2026-10-16",
    "2026-10-30",
    "2026-11-13",
  ];
  const snapshot = ledger({ transactions: paydays.map((d) => income(d, d, 250000)) });

  it("routes the extra paycheck in a 3 payday month", () => {
    expect(thirdPaycheck(snapshot, "2026-10")).toEqual({
      paydays: ["2026-10-02", "2026-10-16", "2026-10-30"],
      routeToSavingsCents: 250000,
    });
  });

  it("returns null for a normal month and for irregular income", () => {
    expect(thirdPaycheck(snapshot, "2026-11")).toBeNull();
    const irregular = ledger({
      transactions: ["2026-09-01", "2026-09-20", "2026-10-02", "2026-11-01"].map((d) =>
        income(d, d, 100),
      ),
    });
    expect(thirdPaycheck(irregular, "2026-10")).toBeNull();
  });
});

describe("autoBudget", () => {
  const snapshot = ledger({
    transactions: [
      ...monthly("dining", HALF_YEAR, [4000, 4100, 9000, 12300, 12400, 20000]),
      ...monthly("rent", HALF_YEAR, [150000, 150000, 150000, 150000, 150000, 150000]),
      ...monthly("moves", HALF_YEAR, [5000, 5000, 5000, 5000, 5000, 5000]),
      spend("ins", "2026-07-01", 120000, "insurance"),
    ],
    recurring: [
      stream({ id: "r", categoryId: "rent", amountCents: -155000, lastDate: "2026-11-01" }),
    ],
  });
  const plan = autoBudget(snapshot, "2026-12");
  const planned = (id: string) => plan.find((l) => l.categoryId === id)?.plannedCents;

  it("rounds flex medians to 5 dollars below 100 and 10 above", () => {
    expect(planned("dining")).toBe(11000);
    expect(
      autoBudget(
        ledger({
          transactions: monthly("dining", HALF_YEAR, [4000, 4100, 4200, 4300, 4400, 4500]),
        }),
        "2026-12",
      )[0]?.plannedCents,
    ).toBe(4500);
  });

  it("uses the latest recurring amount for fixed, else the median", () => {
    expect(planned("rent")).toBe(155000);
  });

  it("spreads non-monthly costs over a year", () => {
    expect(planned("insurance")).toBe(10000);
  });

  it("skips transfers and categories without history", () => {
    expect(planned("moves")).toBeUndefined();
    expect(plan.map((l) => l.categoryId).sort()).toEqual(["dining", "insurance", "rent"]);
    expect(plan.every((l) => l.month === "2026-12" && l.rolloverCents === 0)).toBe(true);
  });
});

describe("copyForward", () => {
  it("copies planned amounts with rollover cleared", () => {
    const budget = [
      line({ month: "2026-11", categoryId: "dining", plannedCents: 5000, rolloverCents: 700 }),
      line({ month: "2026-10", categoryId: "rent", plannedCents: 9 }),
    ];
    expect(copyForward(budget, "2026-11", "2026-12")).toEqual([
      line({ month: "2026-12", categoryId: "dining", plannedCents: 5000, rolloverCents: 0 }),
    ]);
  });
});

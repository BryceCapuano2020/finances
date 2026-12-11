import { describe, expect, it } from "vitest";
import { fixedLineDrift } from "./budget-fixed.ts";
import { category, emptySnapshot, line, tx, withSnapshot } from "./testkit.ts";

const rent = category({ id: "rent", name: "Rent", variability: "fixed" });

const spend = (cents: number) =>
  ["2026-09", "2026-10", "2026-11"].map((month, i) =>
    tx({ id: `t${i}`, date: `${month}-02`, amountCents: -cents, categoryId: "rent" }),
  );

const snapshotWith = (planned: number, actual: number) =>
  withSnapshot({
    categories: [rent],
    budget: [line({ categoryId: "rent", plannedCents: planned })],
    transactions: spend(actual),
  });

describe("fixedLineDrift", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(fixedLineDrift(emptySnapshot())).toEqual([]);
  });

  it("flags a fixed line far from the median actual", () => {
    const [insight] = fixedLineDrift(snapshotWith(150000, 180000));
    expect(insight?.key).toBe("budget_drift:fixed:rent:2026-12");
    expect(insight?.kind).toBe("budget_drift");
    expect(insight?.severity).toBe("act");
    expect(insight?.title).toContain("$300");
    expect(insight?.subjectIds).toEqual(["rent"]);
    expect(insight?.figures).toEqual([
      { label: "Budget", cents: 150000 },
      { label: "Median actual", cents: 180000 },
      { label: "Gap", cents: 30000 },
    ]);
  });

  it("uses warn when the gap is $100 or less", () => {
    const [insight] = fixedLineDrift(snapshotWith(50000, 60000));
    expect(insight?.severity).toBe("warn");
  });

  it("does not flag a gap of exactly 15 percent", () => {
    expect(fixedLineDrift(snapshotWith(100000, 115000))).toEqual([]);
  });

  it("flags a gap just over 15 percent", () => {
    expect(fixedLineDrift(snapshotWith(100000, 115100))).toHaveLength(1);
  });

  it("does not flag a gap of exactly $25", () => {
    expect(fixedLineDrift(snapshotWith(10000, 12500))).toEqual([]);
  });

  it("flags a gap just over $25", () => {
    expect(fixedLineDrift(snapshotWith(10000, 12501))).toHaveLength(1);
  });

  it("describes a budget above actual spend", () => {
    const [insight] = fixedLineDrift(snapshotWith(200000, 150000));
    expect(insight?.title).toContain("above");
  });

  it("ignores flexible categories", () => {
    const snapshot = snapshotWith(150000, 180000);
    snapshot.categories = [{ ...rent, variability: "flexible" }];
    expect(fixedLineDrift(snapshot)).toEqual([]);
  });

  it("ignores budget lines outside the current month", () => {
    const snapshot = snapshotWith(150000, 180000);
    snapshot.budget = [line({ month: "2026-11", categoryId: "rent", plannedCents: 150000 })];
    expect(fixedLineDrift(snapshot)).toEqual([]);
  });

  it("needs history in at least two of the last three months", () => {
    const snapshot = snapshotWith(150000, 180000);
    snapshot.transactions = spend(180000).slice(0, 1);
    expect(fixedLineDrift(snapshot)).toEqual([]);
  });

  it("ignores spending in the current month", () => {
    const snapshot = snapshotWith(150000, 150000);
    snapshot.transactions.push(
      tx({ id: "now", date: "2026-12-03", amountCents: -900000, categoryId: "rent" }),
    );
    expect(fixedLineDrift(snapshot)).toEqual([]);
  });

  it("takes the median across months, not the mean", () => {
    const snapshot = snapshotWith(150000, 150000);
    snapshot.transactions[2] = tx({
      id: "t2",
      date: "2026-11-02",
      amountCents: -900000,
      categoryId: "rent",
    });
    expect(fixedLineDrift(snapshot)).toEqual([]);
  });
});

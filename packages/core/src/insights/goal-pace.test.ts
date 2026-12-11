import { describe, expect, it } from "vitest";
import { goalPace } from "./goal-pace.ts";
import { emptySnapshot, goal, rule, tx, withSnapshot } from "./testkit.ts";

const contributions = (cents: number) =>
  ["2026-10-20", "2026-11-20", "2026-12-10"].map((date, i) =>
    tx({ id: `c${i}`, date, amountCents: -cents, merchant: "Vault Transfer" }),
  );

const snapshotWith = (planned: number, monthly: number) =>
  withSnapshot({
    goals: [
      goal({
        id: "g1",
        name: "Trip",
        targetCents: 60000,
        currentCents: 0,
        monthlyPlannedCents: planned,
      }),
    ],
    rules: [
      rule({
        id: "r1",
        criteria: { merchant: { op: "contains", value: "vault" } },
        actions: { linkGoalId: "g1" },
      }),
    ],
    transactions: contributions(monthly),
  });

describe("goalPace", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(goalPace(emptySnapshot())).toEqual([]);
  });

  it("flags a pace more than 25 percent behind plan", () => {
    const [insight] = goalPace(snapshotWith(10000, 6000));
    expect(insight?.key).toBe("cash_savings:goal_pace:g1:2026-12");
    expect(insight?.severity).toBe("warn");
    expect(insight?.title).toContain("$40");
    expect(insight?.subjectIds).toEqual(["g1"]);
    expect(insight?.figures).toEqual([
      { label: "Planned per month", cents: 10000 },
      { label: "Recent per month", cents: 6000 },
      { label: "Months at plan", value: "6" },
      { label: "Months at pace", value: "10" },
    ]);
  });

  it("does not flag a pace exactly 25 percent behind", () => {
    expect(goalPace(snapshotWith(10000, 7500))).toEqual([]);
  });

  it("flags a pace just over 25 percent behind", () => {
    expect(goalPace(snapshotWith(10000, 7490))).toHaveLength(1);
  });

  it("uses act when the shortfall is over $100 a month", () => {
    expect(goalPace(snapshotWith(300000, 100000))[0]?.severity).toBe("act");
  });

  it("reports a stalled goal", () => {
    const snapshot = snapshotWith(10000, 10000);
    snapshot.transactions = [];
    const [insight] = goalPace(snapshot);
    expect(insight?.figures[3]).toEqual({ label: "Months at pace", value: "none" });
  });

  it("skips goals without a linking rule", () => {
    const snapshot = snapshotWith(10000, 6000);
    snapshot.rules = [];
    expect(goalPace(snapshot)).toEqual([]);
  });

  it("skips goals already reached", () => {
    const snapshot = snapshotWith(10000, 6000);
    snapshot.goals = [
      goal({ id: "g1", targetCents: 60000, currentCents: 60000, monthlyPlannedCents: 10000 }),
    ];
    expect(goalPace(snapshot)).toEqual([]);
  });

  it("skips goals with no planned contribution", () => {
    expect(goalPace(snapshotWith(0, 6000))).toEqual([]);
  });
});

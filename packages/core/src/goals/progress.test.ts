import { describe, expect, it } from "vitest";
import type { Account, Goal } from "../domain.ts";
import { goalProgress } from "./progress.ts";

const account = (id: string, balanceCents: number): Account => ({
  id,
  source: "manual",
  externalId: id,
  name: id,
  institution: "",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: "2030-01-01T00:00:00Z",
});

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: "g",
  name: "Trip",
  targetCents: 100_000,
  currentCents: 5_000,
  monthlyPlannedCents: 10_000,
  ...over,
});

const TODAY = "2030-03-15";

describe("goalProgress", () => {
  it("sums two linked accounts", () => {
    const accounts = [account("a", 30_000), account("b", 20_000), account("c", 9_999)];
    const p = goalProgress(goal({ accountIds: ["a", "b"] }), accounts, TODAY);
    expect(p.savedCents).toBe(50_000);
  });

  it("falls when a balance falls", () => {
    const g = goal({ accountIds: ["a", "b"] });
    const before = goalProgress(g, [account("a", 30_000), account("b", 20_000)], TODAY);
    const after = goalProgress(g, [account("a", 10_000), account("b", 20_000)], TODAY);
    expect(before.savedCents - after.savedCents).toBe(20_000);
  });

  it("counts debts as their balance and floors at zero", () => {
    const p = goalProgress(
      goal({ accountIds: ["a", "b"] }),
      [account("a", 5_000), account("b", -9_000)],
      TODAY,
    );
    expect(p.savedCents).toBe(0);
  });

  it("keeps the stored amount without linked accounts", () => {
    expect(goalProgress(goal(), [account("a", 99)], TODAY).savedCents).toBe(5_000);
    expect(goalProgress(goal({ accountIds: [] }), [], TODAY).savedCents).toBe(5_000);
  });

  it("ignores linked accounts that no longer exist", () => {
    const p = goalProgress(goal({ accountIds: ["a", "gone"] }), [account("a", 7_000)], TODAY);
    expect(p.savedCents).toBe(7_000);
  });

  it("projects the month from remaining over the monthly plan, rounded up", () => {
    const p = goalProgress(goal({ currentCents: 55_000 }), [], TODAY);
    expect(p.projectedMonth).toBe("2030-08");
  });

  it("projects the current month when nothing is left but the goal is not done", () => {
    const p = goalProgress(goal({ currentCents: 99_999 }), [], TODAY);
    expect(p.projectedMonth).toBe("2030-04");
  });

  it("has no projection without a monthly plan", () => {
    expect(goalProgress(goal({ monthlyPlannedCents: 0 }), [], TODAY).projectedMonth).toBeNull();
  });

  it("is done at 100 percent or more with no projection", () => {
    const exact = goalProgress(goal({ currentCents: 100_000 }), [], TODAY);
    const over = goalProgress(goal({ currentCents: 120_000 }), [], TODAY);
    expect([exact.done, over.done]).toEqual([true, true]);
    expect(exact.projectedMonth).toBeNull();
  });

  it("is not done with a zero target", () => {
    expect(goalProgress(goal({ targetCents: 0 }), [], TODAY).done).toBe(false);
  });
});

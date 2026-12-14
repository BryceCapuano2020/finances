import { describe, expect, it } from "vitest";
import type { Account, Goal } from "../domain.ts";
import {
  goalAccounts,
  goalFormErrors,
  goalProgress,
  shownSavedCents,
  takenAccounts,
} from "./progress.ts";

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

describe("late", () => {
  const base = { currentCents: 0, targetCents: 100_000, monthlyPlannedCents: 10_000 };

  it("flags a projection later than the target month", () => {
    expect(goalProgress(goal({ ...base, targetMonth: "2030-06" }), [], TODAY).late).toBe(true);
  });

  it("is on time when the projection meets the target month", () => {
    expect(goalProgress(goal({ ...base, targetMonth: "2031-01" }), [], TODAY).late).toBe(false);
  });

  it("is never late without a target month or when done", () => {
    expect(goalProgress(goal(base), [], TODAY).late).toBe(false);
    expect(
      goalProgress(goal({ ...base, currentCents: 100_000, targetMonth: "2030-01" }), [], TODAY)
        .late,
    ).toBe(false);
  });
});

describe("goalAccounts", () => {
  it("keeps open asset accounts and drops credit, loan and closed ones", () => {
    const of = (id: string, over: Partial<Account>) => ({ ...account(id, 0), ...over });
    const list = [
      of("cash", {}),
      of("invest", { type: "investment" }),
      of("card", { type: "credit" }),
      of("mortgage", { type: "loan" }),
      of("old", { closedOn: "2029-01-01" }),
    ];
    expect(goalAccounts(list).map((a) => a.id)).toEqual(["cash", "invest"]);
  });
});

describe("goal edge cases", () => {
  it("has no projection for a zero target", () => {
    const p = goalProgress(goal({ targetCents: 0, currentCents: 50_000 }), [], TODAY);
    expect(p.projectedMonth).toBeNull();
    expect(p.late).toBe(false);
  });
  it("has no projection past 100 years", () => {
    const p = goalProgress(goal({ monthlyPlannedCents: 1 }), [], TODAY);
    expect(p.projectedMonth).toBeNull();
  });
  it("never projects before the current month", () => {
    const p = goalProgress(goal({ currentCents: 99_999, monthlyPlannedCents: 100_000 }), [], TODAY);
    expect(p.projectedMonth).toBe("2030-04");
  });
});

describe("takenAccounts", () => {
  it("maps accounts to other goals that use them", () => {
    const goals = [
      goal({ id: "a", name: "Trip", accountIds: ["x", "y"] }),
      goal({ id: "b", name: "Car", accountIds: ["z"] }),
    ];
    const taken = takenAccounts(goals, "b");
    expect(taken.get("x")).toBe("Trip");
    expect(taken.has("z")).toBe(false);
  });
});

describe("goalFormErrors", () => {
  const ok = { name: "Trip", target: "$500", linked: 0, current: "", monthly: "" };
  it("accepts a valid draft", () => {
    expect(goalFormErrors(ok)).toEqual({});
  });
  it("flags a missing name and a zero target", () => {
    expect(goalFormErrors({ ...ok, name: " ", target: "$0" })).toEqual({
      name: "Required",
      target: "Above $0",
    });
  });
  it("flags a target above the cap", () => {
    expect(goalFormErrors({ ...ok, target: "$1,000,000,000" }).target).toBeDefined();
  });
  it("flags a monthly or saved value above the same cap", () => {
    expect(goalFormErrors({ ...ok, monthly: "$10,000,001" }).monthly).toBe("Too large");
    expect(goalFormErrors({ ...ok, current: "$10,000,001" }).current).toBe("Too large");
    expect(goalFormErrors({ ...ok, target: "$10,000,000" })).toEqual({});
    expect(goalFormErrors({ ...ok, target: "$10,000,001" }).target).toBe("Too large");
  });
  it("ignores the manual saved value when accounts are linked", () => {
    expect(goalFormErrors({ ...ok, linked: 1, current: "abc" })).toEqual({});
    expect(goalFormErrors({ ...ok, current: "abc" }).current).toBeDefined();
  });
  it("accepts a trailing dot", () => {
    expect(goalFormErrors({ ...ok, current: "$12." })).toEqual({});
  });
});

describe("shownSavedCents", () => {
  it("shows the target for a goal at target, not the account balance", () => {
    const g = goal({ targetCents: 300_000, accountIds: ["a"] });
    const p = goalProgress(g, [account("a", 4_200_000)], TODAY);
    expect(p.savedCents).toBe(4_200_000);
    expect(shownSavedCents(g, p)).toBe(300_000);
  });

  it("shows the saved amount below target", () => {
    const g = goal({ accountIds: ["a"] });
    expect(shownSavedCents(g, goalProgress(g, [account("a", 40_000)], TODAY))).toBe(40_000);
  });
});

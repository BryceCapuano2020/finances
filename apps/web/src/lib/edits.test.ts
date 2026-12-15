import type { Category, Goal, Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  deleteGoal,
  deleteRule,
  moveRuleTo,
  reinsertGoals,
  reinsertRules,
  saveCategory,
  saveGoal,
  saveRule,
  setPlanned,
  setRules,
} from "./edits.ts";
import type { Snapshot } from "./merchant.ts";

const category = (id: string): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});
const goal = (id: string): Goal => ({
  id,
  name: id,
  targetCents: 100,
  currentCents: 10,
  monthlyPlannedCents: 5,
});
const rule = (id: string): Rule => ({ id, criteria: {}, actions: {} });

const snapshot = {
  budget: [{ month: "2030-12", categoryId: "a", plannedCents: 100, rolloverCents: 7 }],
  categories: [category("a")],
  goals: [goal("g1")],
  rules: [rule("r1"), rule("r2"), rule("r3")],
} as unknown as Snapshot;

describe("setPlanned", () => {
  it("updates a line and keeps its rollover", () => {
    const next = setPlanned(snapshot, "2030-12", "a", 250);
    expect(next.budget).toEqual([
      { month: "2030-12", categoryId: "a", plannedCents: 250, rolloverCents: 7 },
    ]);
  });
  it("adds a line with no rollover", () => {
    const next = setPlanned(snapshot, "2030-12", "b", 50);
    expect(next.budget.at(-1)).toEqual({
      month: "2030-12",
      categoryId: "b",
      plannedCents: 50,
      rolloverCents: 0,
    });
  });
});

describe("saveCategory and saveGoal", () => {
  it("replace by id or append", () => {
    expect(
      saveCategory(snapshot, { ...category("a"), name: "A2" }).categories.map((c) => c.name),
    ).toEqual(["A2"]);
    expect(saveCategory(snapshot, category("b")).categories.length).toBe(2);
    expect(saveGoal(snapshot, { ...goal("g1"), name: "X" }).goals[0]?.name).toBe("X");
    expect(saveGoal(snapshot, goal("g2")).goals.length).toBe(2);
  });
  it("deletes a goal", () => {
    expect(deleteGoal(snapshot, "g1").goals).toEqual([]);
  });
});

describe("rules", () => {
  const ids = (s: Snapshot) => s.rules.map((r) => r.id);
  it("appends, deletes and replaces", () => {
    expect(ids(saveRule(snapshot, rule("r4")))).toEqual(["r1", "r2", "r3", "r4"]);
    expect(ids(deleteRule(snapshot, "r2"))).toEqual(["r1", "r3"]);
  });
  it("moves a rule to an index, clamped to the list", () => {
    expect(ids(moveRuleTo(snapshot, "r3", 0))).toEqual(["r3", "r1", "r2"]);
    expect(ids(moveRuleTo(snapshot, "r1", 2))).toEqual(["r2", "r3", "r1"]);
    expect(ids(moveRuleTo(snapshot, "r1", 9))).toEqual(["r2", "r3", "r1"]);
    expect(ids(moveRuleTo(snapshot, "r2", -4))).toEqual(["r2", "r1", "r3"]);
    expect(ids(moveRuleTo(snapshot, "gone", 1))).toEqual(["r1", "r2", "r3"]);
  });
  it("puts restored rules back at their old places", () => {
    const left = deleteRule(deleteRule(snapshot, "r1"), "r3").rules;
    const restored = [rule("r1"), rule("r3")];
    expect(reinsertRules(left, restored, ["r1", "r2", "r3"]).map((r) => r.id)).toEqual([
      "r1",
      "r2",
      "r3",
    ]);
    const added = [rule("n"), ...left];
    expect(reinsertRules(added, restored, ["r1", "r2", "r3"]).map((r) => r.id)).toEqual([
      "r1",
      "r2",
      "r3",
      "n",
    ]);
  });
  it("replaces the whole list", () => {
    expect(ids(setRules(snapshot, [rule("x")]))).toEqual(["x"]);
  });
});

describe("budget editing helpers", () => {
  const base = {
    budget: [
      { month: "2030-11", categoryId: "a", plannedCents: 100, rolloverCents: 0 },
      { month: "2030-12", categoryId: "a", plannedCents: 200, rolloverCents: 5 },
    ],
  } as unknown as Snapshot;
  it("replaces one month's lines and leaves the others", async () => {
    const { setMonthLines } = await import("./edits.ts");
    const next = setMonthLines(base, "2030-12", [
      { month: "2030-12", categoryId: "b", plannedCents: 50, rolloverCents: 0 },
    ]);
    expect(next.budget.map((l) => `${l.month}:${l.categoryId}`)).toEqual([
      "2030-11:a",
      "2030-12:b",
    ]);
  });
  it("stores settings on the snapshot", async () => {
    const { setBudgetSettings } = await import("./edits.ts");
    const settings = {
      savingsTargetCents: 1,
      offCategoryIds: [],
      sinkingFunds: [],
    };
    expect(setBudgetSettings(base, settings).budgetSettings).toEqual(settings);
  });
  it("knows when a month needs a copy from the previous one", async () => {
    const { needsMonthCopy } = await import("./edits.ts");
    expect(needsMonthCopy(base, "2030-12")).toBe(false);
    expect(needsMonthCopy(base, "2031-01")).toBe(true);
    expect(needsMonthCopy(base, "2030-10")).toBe(false);
  });
});

describe("reinsertGoals", () => {
  it("puts restored goals back in their original order", () => {
    const goal = (id: string) => ({
      id,
      name: id,
      targetCents: 100,
      currentCents: 0,
      monthlyPlannedCents: 0,
    });
    const base = { goals: [goal("g2"), goal("g4")] } as unknown as Snapshot;
    const next = reinsertGoals(base, [goal("g1"), goal("g3")], ["g1", "g2", "g3", "g4"]);
    expect(next.goals.map((g) => g.id)).toEqual(["g1", "g2", "g3", "g4"]);
  });
});

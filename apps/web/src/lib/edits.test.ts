import type { Category, Goal, Rule, Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  deleteGoal,
  deleteRule,
  moveRule,
  saveCategory,
  saveGoal,
  saveRule,
  setPlanned,
} from "./edits.ts";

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
  it("moves up and down, clamped at the ends", () => {
    expect(ids(moveRule(snapshot, "r2", -1))).toEqual(["r2", "r1", "r3"]);
    expect(ids(moveRule(snapshot, "r2", 1))).toEqual(["r1", "r3", "r2"]);
    expect(ids(moveRule(snapshot, "r1", -1))).toEqual(["r1", "r2", "r3"]);
    expect(ids(moveRule(snapshot, "r3", 1))).toEqual(["r1", "r2", "r3"]);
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
      cappedCategoryIds: [],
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

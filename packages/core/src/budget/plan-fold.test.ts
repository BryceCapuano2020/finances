import { describe, expect, it } from "vitest";
import type { BudgetLine } from "../domain.ts";
import { foldPlan, type PlanBatch, type PlanStep, samePlan } from "./plan-fold.ts";

const line = (month: string, categoryId: string, plannedCents: number, rolloverCents = 0) => ({
  month,
  categoryId,
  plannedCents,
  rolloverCents,
});

const set = (month: string, categoryId: string, plannedCents: number | null): PlanStep => ({
  kind: "set",
  month,
  categoryId,
  plannedCents,
});

const batch = (id: string, steps: PlanStep[]): PlanBatch => ({
  id,
  openMonth: "2031-02",
  writes: steps.flatMap((s) => (s.kind === "set" ? [s.month] : [])),
  steps,
  inForce: true,
});

const start: BudgetLine[] = [line("2031-01", "a", 100), line("2031-02", "a", 100, 40)];

describe("a plan folded from its history", () => {
  it("does not reproduce a plan that was only partly undone", () => {
    const edit = batch("x", [set("2031-02", "a", 200), set("2031-02", "b", 300)]);
    const stored = [line("2031-01", "a", 100), line("2031-02", "a", 100, 40)];
    stored.push(line("2031-02", "b", 300));
    for (const inForce of [true, false])
      expect(samePlan(foldPlan(start, [{ ...edit, inForce }]).lines, stored)).toBe(false);
  });

  it("drops the rollover of the line kept at zero, as a write does", () => {
    const cleared = foldPlan(start, [batch("x", [set("2031-02", "a", null)])]);
    expect(cleared.lines.filter((l) => l.month === "2031-02")).toEqual([line("2031-02", "a", 0)]);
  });

  it("names the later change that needs a category no longer created", () => {
    const made = { ...batch("made", []), creates: ["n"], inForce: false };
    const used = batch("used", [set("2031-02", "n", 500)]);
    expect(foldPlan(start, [made, used]).missing).toEqual({ batchId: "used", categoryId: "n" });
  });

  it("tells apart plans that differ only in a zero line", () => {
    expect(samePlan(start, [...start, line("2031-02", "b", 0)])).toBe(false);
    expect(samePlan(start, [...start].reverse())).toBe(true);
  });

  it("takes an undone merge out of the months its undo writes down", () => {
    const from = [line("2031-01", "food", 100), line("2031-01", "fun", 200)];
    const merge = { ...batch("m", [{ kind: "merge", from: "food", into: "fun" }]), inForce: false };
    const undo = { ...batch("u", []), writes: ["2031-01"], shownWith: { m: true } };
    const { lines } = foldPlan(from, [merge, undo]);
    expect(lines.filter((l) => l.month === "2031-02")).toEqual(
      from.map((l) => ({ ...l, month: "2031-02" })),
    );
  });

  it("set food, change three lines, set food, undo the 2nd, 3rd and 1st, redo the 2nd", () => {
    const cats = ["food", "fun", "rent"];
    const from = cats.map((c, i) => line("2031-01", c, 100 * (i + 1)));
    const edit = (id: string, steps: PlanStep[], inForce: boolean) => ({
      ...batch(id, steps),
      inForce,
    });
    const undo = (id: string, shownWith: Record<string, boolean>) => ({
      ...batch(id, []),
      writes: ["2031-02"],
      shownWith,
    });
    const { lines, missing } = foldPlan(from, [
      edit("first", [set("2031-02", "food", 150)], false),
      edit(
        "second",
        cats.map((c, i) => set("2031-02", c, 250 + 10 * i)),
        true,
      ),
      edit("third", [set("2031-02", "food", 400)], false),
      undo("undo second", { second: true }),
      undo("undo third", { third: true }),
      undo("undo first", { first: true }),
      undo("redo second", { second: false }),
    ]);
    expect(missing).toBeNull();
    expect(
      samePlan(lines, [...from, ...cats.map((c, i) => line("2031-02", c, 250 + 10 * i))]),
    ).toBe(true);
  });
});

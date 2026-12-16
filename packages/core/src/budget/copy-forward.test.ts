import { describe, expect, it } from "vitest";
import { line } from "../insights/testkit.ts";
import { mergeBudgetLines } from "./copy-forward.ts";

const shape = (lines: ReturnType<typeof line>[]) =>
  lines.map((l) => [l.month, l.categoryId, l.plannedCents, l.rolloverCents]);

describe("mergeBudgetLines", () => {
  it("adds plan and rollover when both categories have a line that month", () => {
    const lines = [
      line({ month: "2030-12", categoryId: "a", plannedCents: 20_000, rolloverCents: 1_000 }),
      line({ month: "2030-12", categoryId: "b", plannedCents: 5_000, rolloverCents: -500 }),
    ];
    expect(shape(mergeBudgetLines(lines, "a", "b"))).toEqual([["2030-12", "b", 25_000, 500]]);
  });

  it("moves a line to the target in a month the target has none", () => {
    const lines = [
      line({ month: "2030-11", categoryId: "a", plannedCents: 20_000, rolloverCents: 1_000 }),
      line({ month: "2030-12", categoryId: "b", plannedCents: 5_000, rolloverCents: -500 }),
    ];
    expect(shape(mergeBudgetLines(lines, "a", "b"))).toEqual([
      ["2030-11", "b", 20_000, 1_000],
      ["2030-12", "b", 5_000, -500],
    ]);
  });

  it("leaves other categories alone", () => {
    const lines = [line({ month: "2030-12", categoryId: "c", plannedCents: 3_000 })];
    expect(mergeBudgetLines(lines, "a", "b")).toEqual(lines);
  });
});

import type { BudgetLine, Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { fillEmpty, plannedTotalCents, turnedOff } from "./budget.ts";

const cat = (id: string, variability: Category["variability"]): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});

const line = (categoryId: string, plannedCents: number): BudgetLine => ({
  month: "2030-12",
  categoryId,
  plannedCents,
  rolloverCents: 0,
});

describe("turnedOff", () => {
  it("lists the turned off categories", () => {
    const categories = [cat("rent", "fixed"), cat("food", "flexible"), cat("gym", "fixed")];
    expect(turnedOff(categories, ["food", "gym"]).map((c) => c.id)).toEqual(["food", "gym"]);
  });
});

describe("fillEmpty", () => {
  it("keeps only suggestions for categories with no line", () => {
    const suggested = [line("rent", 100), line("food", 200), line("car", 300)];
    expect(fillEmpty([line("food", 0)], suggested).map((l) => l.categoryId)).toEqual([
      "rent",
      "car",
    ]);
  });
});

describe("plannedTotalCents", () => {
  it("adds every line", () => {
    expect(plannedTotalCents([line("a", 30000)], [line("b", 12000), line("c", 500)])).toBe(42500);
  });
});

import type { BudgetLine, Category, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { budgetSections } from "./budget.ts";

const cat = (id: string, variability: Category["variability"], rollover = false): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability,
  rollover,
  emoji: "",
  disabled: false,
});
const line = (categoryId: string, plannedCents: number, rolloverCents = 0): BudgetLine => ({
  month: "2030-12",
  categoryId,
  plannedCents,
  rolloverCents,
});
const tx = (categoryId: string, date: string, amountCents: number): Transaction => ({
  id: `${categoryId}${date}${amountCents}`,
  accountId: "a",
  date,
  amountCents,
  merchant: "m",
  rawDescription: "m",
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});

const categories = [cat("rent", "fixed"), cat("food", "flexible", true), cat("car", "non_monthly")];
const lines = [line("rent", 200000), line("food", 45000, 5000), line("car", 10000)];
const txs = [
  tx("rent", "2030-12-01", -200000),
  tx("food", "2030-12-03", -30000),
  tx("food", "2030-12-04", -5000),
  tx("food", "2030-11-30", -99999),
  tx("food", "2030-12-05", 1000),
  tx("car", "2030-12-06", -12000),
];

describe("budgetSections", () => {
  const sections = budgetSections("2030-12", categories, lines, txs);
  it("splits by variability in order", () => {
    expect(sections.map((s) => s.key)).toEqual(["fixed", "flexible", "non_monthly"]);
  });
  it("computes spent net of refunds, within the month", () => {
    const food = sections[1]?.rows[0];
    expect(food?.spentCents).toBe(34000);
    expect(food?.availableCents).toBe(16000);
    expect(food?.rolloverCents).toBe(5000);
    expect(food?.pct).toBeCloseTo(34000 / 50000);
    expect(food?.tone).toBe("good");
  });
  it("marks overspend", () => {
    const car = sections[2]?.rows[0];
    expect(car?.tone).toBe("bad");
    expect(car?.availableCents).toBe(-2000);
  });
  it("totals a section", () => {
    expect(sections[0]?.plannedCents).toBe(200000);
    expect(sections[0]?.spentCents).toBe(200000);
  });
});

describe("rows without a budget line", () => {
  it("still list enabled expense categories at zero", () => {
    const rows = budgetSections("2030-12", categories, [], []).flatMap((s) => s.rows);
    expect(rows.map((r) => r.category.id)).toEqual(["rent", "food", "car"]);
    expect(rows.every((r) => r.plannedCents === 0)).toBe(true);
  });

  it("lists every expense category with its spend when the month has no lines", () => {
    const sections = budgetSections(
      "2030-12",
      categories,
      [],
      txs.filter((t) => t.date.startsWith("2030-12")),
    );
    const rows = sections.flatMap((s) => s.rows);
    expect(rows.map((r) => [r.category.id, r.plannedCents, r.spentCents])).toEqual([
      ["rent", 0, 200000],
      ["food", 0, 34000],
      ["car", 0, 12000],
    ]);
  });
});

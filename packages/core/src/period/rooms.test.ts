import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { account, category, line, tx } from "../insights/testkit.ts";
import { roomFigures } from "./rooms.ts";

const TODAY = "2026-12-12";

describe("roomFigures", () => {
  const snapshot = ledger({
    accounts: [account({ id: "a1", balanceCents: 50_000 })],
    transactions: [
      spend("s1", "2026-12-02", 3000),
      spend("s2", "2026-12-10", 1000),
      tx({
        id: "r1",
        date: "2026-12-11",
        accountId: "a2",
        amountCents: -500,
        categoryId: "dining",
        reviewed: false,
      }),
      tx({ id: "p1", date: "2026-12-12", amountCents: -500, categoryId: "dining", pending: true }),
      spend("old", "2026-11-20", 800),
    ],
    budget: [line({ categoryId: "dining", plannedCents: 10_000 })],
  });
  const figures = roomFigures(snapshot, TODAY);

  it("sums month-to-date spending with a 14 day heat row", () => {
    expect(figures.spending.spentCents).toBe(5000);
    expect(figures.spending.heat).toHaveLength(14);
    expect(figures.spending.heat.at(-1)).toBeGreaterThan(0);
    expect(figures.spending.heat.at(-2)).toBeGreaterThan(0);
  });

  it("counts the review queue and the reviewed share of settled transactions", () => {
    expect(figures.review.count).toBe(1);
    expect(figures.review.doneFraction).toBeCloseTo(2 / 3);
  });

  it("is done when nothing settled this month", () => {
    expect(roomFigures(ledger({}), TODAY).review.doneFraction).toBe(1);
  });

  it("shows flex left and how much of the flex budget is used", () => {
    expect(figures.plan.flexLeftCents).toBe(5000);
    expect(figures.plan.usedFraction).toBeCloseTo(0.5);
  });

  it("matches the hero flex left when a category is over", () => {
    const over = ledger({
      categories: [
        category({ id: "dining", variability: "flexible" }),
        category({ id: "fun", variability: "flexible" }),
      ],
      transactions: [
        spend("a", "2026-12-02", 20_000, "dining"),
        spend("b", "2026-12-03", 25_000, "fun"),
      ],
      budget: [
        line({ categoryId: "dining", plannedCents: 30_000 }),
        line({ categoryId: "fun", plannedCents: 10_000 }),
      ],
    });
    const plan = roomFigures(over, TODAY).plan;
    expect(plan.flexLeftCents).toBe(-5000);
    expect(plan.usedFraction).toBe(1);
  });

  it("clamps used fraction and handles no budget", () => {
    const over = ledger({
      transactions: [spend("x", "2026-12-02", 20_000)],
      budget: [line({ categoryId: "dining", plannedCents: 10_000 })],
    });
    expect(roomFigures(over, TODAY).plan.usedFraction).toBe(1);
    expect(roomFigures(ledger({}), TODAY).plan.usedFraction).toBe(0);
  });

  it("sums open account balances for net worth", () => {
    expect(figures.wealth.netWorthCents).toBe(50_000);
    expect(roomFigures(ledger({}), TODAY).wealth).toEqual({ netWorthCents: 0 });
  });

  it("leaves hidden and closed accounts out of net worth", () => {
    const snapshot = ledger({
      accounts: [
        account({ id: "cash", balanceCents: 500_000 }),
        account({ id: "loan", type: "loan", balanceCents: -2_000_000, hidden: true }),
        account({ id: "old", balanceCents: 7_000, closedOn: "2026-11-01" }),
      ],
    });
    expect(roomFigures(snapshot, TODAY).wealth.netWorthCents).toBe(500_000);
  });
});

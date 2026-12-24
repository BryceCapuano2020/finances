import { describe, expect, it } from "vitest";
import { heroFigures } from "../budget/hero.ts";
import { spentInRange } from "../budget/spend.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { planView } from "../views/plan.ts";
import { cashFlow } from "./cash-flow.ts";

const categories = [
  category({ id: "food", name: "Food", group: "Living" }),
  category({ id: "fun", name: "Fun", group: "Living" }),
  category({ id: "rent", name: "Rent", group: "Housing" }),
  category({ id: "pay", name: "Pay", group: "Income", kind: "income" }),
  category({ id: "xfer", name: "Move", group: "Transfers", kind: "transfer" }),
];

const messy = (withIncome: boolean) =>
  withSnapshot({
    asOf: "2030-12-15",
    accounts: [account({ id: "a1" }), account({ id: "a2" })],
    categories,
    transactions: [
      tx({ id: "r", categoryId: "rent", amountCents: -120000, date: "2030-12-01" }),
      tx({ id: "f1", categoryId: "food", amountCents: -8000, date: "2030-12-03" }),
      tx({ id: "f2", categoryId: "food", amountCents: -2550, date: "2030-12-04", pending: true }),
      tx({ id: "refund", categoryId: "food", amountCents: 1500, date: "2030-12-05" }),
      tx({ id: "fun", categoryId: "fun", amountCents: 4000, date: "2030-12-06" }),
      tx({
        id: "skip",
        categoryId: "fun",
        amountCents: -9900,
        date: "2030-12-07",
        countAsSpending: false,
      }),
      tx({ id: "x1", categoryId: "xfer", amountCents: -50000, date: "2030-12-08" }),
      tx({ id: "o", accountId: "a1", categoryId: null, amountCents: -30000, date: "2030-12-09" }),
      ...(withIncome
        ? [tx({ id: "pay", categoryId: "pay", amountCents: 500000, date: "2030-12-02" })]
        : []),
    ],
  });

describe("one spent number", () => {
  it("is the same in the hero, cash flow expenses and the middle node", () => {
    const s = messy(false);
    const hero = heroFigures(s, "2030-12", "2030-12-15").spentCents;
    const flow = cashFlow(s, "2030-12-01", "2030-12-31");
    const hub = flow.nodes.find((n) => n.id === "hub")?.valueCents;
    const groups = flow.nodes.filter((n) => n.col === 2).reduce((a, n) => a + n.valueCents, 0);
    expect(hero).toBe(120000 + 8000 + 2550 - 1500 - 4000 + 30000);
    expect(spentInRange(s, "2030-12-01", "2030-12-31")).toBe(hero);
    expect(flow.expenseCents).toBe(hero);
    expect(hub).toBe(hero + 4000);
    expect(groups - 4000).toBe(hero);
  });

  it("keeps expenses equal to the spent figure when income lands", () => {
    const s = messy(true);
    const flow = cashFlow(s, "2030-12-01", "2030-12-31");
    expect(flow.expenseCents).toBe(spentInRange(s, "2030-12-01", "2030-12-31"));
    const out = flow.nodes.filter((n) => n.col === 2).reduce((a, n) => a + n.valueCents, 0);
    expect(out).toBe(500000 + 4000);
  });
});

describe("a confirmed payback", () => {
  const base = (confirmed: boolean) =>
    withSnapshot({
      asOf: "2030-12-15",
      accounts: [account({ id: "a1" })],
      categories,
      paybackLinks: confirmed
        ? [{ id: "l", chargeId: "dinner", paybackId: "back", confirmed: true }]
        : [],
      transactions: [
        tx({ id: "dinner", categoryId: "food", amountCents: -8000, date: "2030-12-03" }),
        tx({ id: "back", categoryId: null, amountCents: 4000, date: "2030-12-05" }),
      ],
    });

  it("moves the hero, the Plan row and the Breakdown by the same amount", () => {
    const figures = (confirmed: boolean) => {
      const s = base(confirmed);
      const row = planView(s, "2030-12", { today: "2030-12-15" })
        .sections.flatMap((section) => section.rows)
        .find((r) => r.id === "food");
      const food = cashFlow(s, "2030-12-01", "2030-12-31").nodes.find(
        (n) => n.categoryId === "food",
      );
      return {
        hero: heroFigures(s, "2030-12", "2030-12-15").spentCents,
        plan: row?.spentCents,
        range: spentInRange(s, "2030-12-01", "2030-12-31"),
        breakdown: food?.valueCents,
      };
    };
    expect(figures(false).plan).toBe(8000);
    expect(figures(true)).toEqual({ hero: 4000, plan: 4000, range: 4000, breakdown: 4000 });
  });
});

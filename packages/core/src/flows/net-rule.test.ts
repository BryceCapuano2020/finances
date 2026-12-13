import { describe, expect, it } from "vitest";
import { flexibleOnly } from "../budget/calendar.ts";
import { heroFigures } from "../budget/hero.ts";
import { countedSpending, spentInRange } from "../budget/spend.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";
import { categoryActivity } from "./category-activity.ts";

const categories = [
  category({ id: "shop", name: "Shopping", group: "Fun" }),
  category({ id: "rent", name: "Rent", group: "Housing" }),
  category({ id: "trip", name: "Travel", group: "Fun" }),
  category({ id: "pay", name: "Pay", group: "Income", kind: "income" }),
];

const base = [
  tx({ id: "rent", categoryId: "rent", amountCents: -200000, date: "2030-12-01" }),
  tx({ id: "gear", categoryId: "shop", amountCents: -12000, date: "2030-12-05" }),
  tx({ id: "ret", categoryId: "shop", amountCents: 90000, date: "2030-12-07" }),
  tx({ id: "friend", categoryId: "trip", amountCents: 5000, date: "2030-12-06" }),
];

const snap = (transactions: ReturnType<typeof tx>[], extra = {}) =>
  withSnapshot({
    asOf: "2030-12-10",
    accounts: [account({ id: "a1" })],
    categories,
    transactions,
    ...extra,
  });

const recategorize = (rows: ReturnType<typeof tx>[], id: string, categoryId: string) =>
  rows.map((t) => (t.id === id ? { ...t, categoryId } : t));

const total = (s: ReturnType<typeof snap>) => spentInRange(s, "2030-12-01", "2030-12-31");

describe("one net rule for refunds", () => {
  it("nets a refund larger than its category inside spending", () => {
    expect(total(snap(base))).toBe(200000 + 12000 - 90000 - 5000);
  });

  it("keeps total spending when a charge moves to another category", () => {
    const before = total(snap(base));
    expect(total(snap(recategorize(base, "rent", "shop")))).toBe(before);
    expect(total(snap(recategorize(base, "gear", "rent")))).toBe(before);
  });

  it("gives the hero, cash flow and calendar the same total", () => {
    const s = snap(recategorize(base, "rent", "shop"));
    const spent = total(s);
    expect(heroFigures(s, "2030-12", "2030-12-10").spentCents).toBe(spent);
    expect(cashFlow(s, "2030-12-01", "2030-12-31").expenseCents).toBe(spent);
    expect(countedSpending(s, "2030-12").reduce((a, t) => a - t.amountCents, 0)).toBe(spent);
  });

  it("counts a person's refund in its category, not as income or a transfer", () => {
    const s = snap(base);
    expect(countedSpending(s, "2030-12").map((t) => t.id)).toContain("friend");
    expect(cashFlow(s, "2030-12-01", "2030-12-31").incomeCents).toBe(0);
  });

  it("lets a manual edit beat the rule", () => {
    const off = snap(base.map((t) => (t.id === "ret" ? { ...t, countAsSpending: false } : t)));
    expect(total(off)).toBe(200000 + 12000 - 5000);
  });
});

describe("category totals agree with the drill-in", () => {
  it("nets a confirmed payback inside the charge", () => {
    const s = snap(
      [
        tx({ id: "c", categoryId: "shop", amountCents: -12000, date: "2030-12-05" }),
        tx({ id: "p", categoryId: "shop", amountCents: 4500, date: "2030-12-06" }),
      ],
      { paybackLinks: [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }] },
    );
    const slice = heroFigures(s, "2030-12", "2030-12-10").breakdown.find(
      (b) => b.categoryId === "shop",
    );
    expect(slice?.cents).toBe(7500);
    expect(countedSpending(s, "2030-12").map((t) => t.amountCents)).toEqual([-7500]);
    expect(categoryActivity(s, "shop", "2030-12-01", "2030-12-31").map((t) => t.id)).toEqual([
      "c",
      "p",
    ]);
  });
});

describe("flexible spending", () => {
  it("leaves uncategorized rows out, like the Plan flexible figure", () => {
    const s = snap([
      tx({ id: "u", categoryId: null, amountCents: -14800, date: "2030-12-08" }),
      tx({ id: "g", categoryId: "shop", amountCents: -5000, date: "2030-12-09" }),
    ]);
    expect(flexibleOnly(s).transactions.map((t) => t.id)).toEqual(["g"]);
  });

  it("keeps an uncategorized payback so its charge still nets", () => {
    const s = snap(
      [
        tx({ id: "g", categoryId: "shop", amountCents: -12000, date: "2030-12-09" }),
        tx({ id: "p", categoryId: null, amountCents: 4500, date: "2030-12-10" }),
      ],
      { paybackLinks: [{ id: "l", chargeId: "g", paybackId: "p", confirmed: true }] },
    );
    expect(flexibleOnly(s).transactions.map((t) => t.id)).toEqual(["g", "p"]);
  });
});

describe("uncategorized money", () => {
  const rows = [
    tx({ id: "out", categoryId: null, amountCents: -14800, date: "2030-12-08" }),
    tx({ id: "in", categoryId: null, amountCents: 2000, date: "2030-12-05" }),
    tx({ id: "pay", categoryId: "pay", amountCents: 100000, date: "2030-12-02" }),
  ];
  it("counts uncategorized out as spending and uncategorized in as nothing", () => {
    const s = snap(rows);
    const flow = cashFlow(s, "2030-12-01", "2030-12-31");
    expect(flow.incomeCents).toBe(100000);
    expect(flow.expenseCents).toBe(14800 - 2000);
    expect(flow.expenseCents).toBe(total(s));
    expect(flow.nodes.find((n) => n.id === "cat:Uncategorized")?.valueCents).toBe(12800);
  });
});

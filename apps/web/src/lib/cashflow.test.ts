import type { Category, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { cashFlow, displayedSavingsRate } from "./cashflow.ts";

const cat = (id: string, group: string, kind: Category["kind"]): Category => ({
  id,
  name: id,
  group,
  kind,
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
});
const tx = (categoryId: string | null, amountCents: number, date = "2030-12-05"): Transaction => ({
  id: `${categoryId}${amountCents}${date}`,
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

const categories = [
  cat("pay", "Income", "income"),
  cat("rent", "Housing", "expense"),
  cat("food", "Living", "expense"),
  cat("fun", "Living", "expense"),
  cat("xfer", "Transfers", "transfer"),
];

describe("cashFlow", () => {
  const txs = [
    tx("pay", 500000),
    tx("rent", -200000),
    tx("food", -60000),
    tx("food", 5000),
    tx("fun", -20000),
    tx("xfer", -100000),
    tx(null, -10000),
    tx("rent", -999, "2030-11-30"),
  ];
  const r = cashFlow(categories, txs, "2030-12-01", "2030-12-31");
  it("totals", () => {
    expect(r.incomeCents).toBe(500000);
    expect(r.expenseCents).toBe(285000);
    expect(r.netCents).toBe(215000);
    expect(r.savingsRate).toBeCloseTo(0.43);
  });
  it("builds nodes by column", () => {
    const col = (n: number) => r.nodes.filter((x) => x.col === n).map((x) => x.label);
    expect(col(0)).toEqual(["pay"]);
    expect(col(1)).toEqual(["Income"]);
    expect(col(2)).toEqual(["Housing", "Living", "Uncategorized", "Savings"]);
    expect(col(3)).toEqual(["rent", "food", "fun", "Uncategorized"]);
  });
  it("links conserve flow", () => {
    const out = (id: string) =>
      r.links.filter((l) => l.source === id).reduce((s, l) => s + l.valueCents, 0);
    const into = (id: string) =>
      r.links.filter((l) => l.target === id).reduce((s, l) => s + l.valueCents, 0);
    expect(out("hub")).toBe(500000);
    expect(into("group:Living")).toBe(75000);
    expect(out("group:Living")).toBe(75000);
  });
  it("adds a deficit source when spending exceeds income", () => {
    const d = cashFlow(
      categories,
      [tx("pay", 1000), tx("rent", -3000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(d.netCents).toBe(-2000);
    expect(d.nodes.some((n) => n.label === "Deficit" && n.col === 0)).toBe(true);
    expect(d.savingsRate).toBe(-1);
  });
  it("handles no income", () => {
    expect(cashFlow(categories, [], "2030-12-01", "2030-12-31").savingsRate).toBe(0);
  });
});

describe("transfers and refunds", () => {
  const withMerchant = (merchant: string, amountCents: number): Transaction => ({
    ...tx(null, amountCents),
    id: merchant,
    merchant,
    rawDescription: merchant.toUpperCase(),
  });
  const cats = [
    ...categories,
    cat("ccpay", "Transfers", "transfer"),
    cat("adjust", "Transfers", "transfer"),
  ];
  it("keeps transfer kinds out of both in and out", () => {
    const r = cashFlow(
      cats,
      [
        tx("pay", 100000),
        tx("food", -20000),
        tx("ccpay", -50000),
        tx("ccpay", 50000),
        tx("adjust", -7000),
      ],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.incomeCents).toBe(100000);
    expect(r.expenseCents).toBe(20000);
  });
  it("uses category kind only for transfers, never the merchant", () => {
    const r = cashFlow(
      cats,
      [
        tx("pay", 100000),
        withMerchant("Online Transfer to Savings", -30000),
        withMerchant("Corner Market", -5000),
      ],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.expenseCents).toBe(35000);
  });
  it("treats refunds in expense categories as less spending, never income", () => {
    const r = cashFlow(
      cats,
      [tx("food", -20000), tx("food", 5000), tx("pay", 100000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.incomeCents).toBe(100000);
    expect(r.expenseCents).toBe(15000);
  });
  it("counts uncategorized deposits as income", () => {
    const r = cashFlow(
      cats,
      [withMerchant("Friend repays dinner", 4000), tx("pay", 100000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.incomeCents).toBe(104000);
    expect(r.nodes.some((n) => n.col === 0 && n.label === "Uncategorized")).toBe(true);
  });
});

describe("displayedSavingsRate", () => {
  const flow = (incomeCents: number, savingsRate: number) =>
    ({ incomeCents, savingsRate }) as never;
  it("is null when month income is under 10% of the trailing monthly average", () => {
    expect(displayedSavingsRate(flow(10000, 0.5), flow(900000, 0.3), 90)).toBeNull();
  });
  it("shows the rate otherwise", () => {
    expect(displayedSavingsRate(flow(100000, 0.4), flow(900000, 0.3), 90)).toBe(0.4);
  });
  it("is clamped to plus or minus 100%", () => {
    expect(displayedSavingsRate(flow(100000, -3), flow(900000, 0.3), 90)).toBe(-1);
    expect(displayedSavingsRate(flow(100000, 2), flow(900000, 0.3), 90)).toBe(1);
  });
  it("shows the rate when there is no trailing income to compare", () => {
    expect(displayedSavingsRate(flow(0, 0), flow(0, 0), 90)).toBe(0);
  });
});

describe("totals net refunds against spending", () => {
  it("floors a category whose refunds exceed its spending at zero", () => {
    const r = cashFlow(
      categories,
      [tx("pay", 100000), tx("food", -10000), tx("fun", -3000), tx("fun", 5000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.expenseCents).toBe(10000);
    expect(r.netCents).toBe(90000);
  });

  it("keeps the Sankey in balance when a category nets negative", () => {
    const r = cashFlow(
      categories,
      [tx("pay", 100000), tx("food", -10000), tx("fun", -3000), tx("fun", 5000)],
      "2030-12-01",
      "2030-12-31",
    );
    const out = (id: string) =>
      r.links.filter((l) => l.source === id).reduce((s, l) => s + l.valueCents, 0);
    const into = (id: string) =>
      r.links.filter((l) => l.target === id).reduce((s, l) => s + l.valueCents, 0);
    expect(into("hub")).toBe(out("hub"));
  });

  it("equals the plain sum of expense and income amounts for any month", () => {
    let seed = 11;
    const rand = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % n;
    };
    const ids = ["pay", "rent", "food", "fun", "xfer", null];
    for (let run = 0; run < 50; run++) {
      const txs = Array.from({ length: 30 }, () =>
        tx(ids[rand(ids.length)] ?? null, (rand(2) ? 1 : -1) * (rand(90000) + 100)),
      ).map((t, i) => ({ ...t, id: `r${run}-${i}` }));
      const kind = (t: Transaction) => categories.find((c) => c.id === t.categoryId)?.kind;
      const expected = {
        income: txs
          .filter((t) => kind(t) === "income" || (!t.categoryId && t.amountCents > 0))
          .reduce((s, t) => s + t.amountCents, 0),
        expense: -txs
          .filter((t) => kind(t) === "expense" || (!t.categoryId && t.amountCents < 0))
          .reduce((s, t) => s + t.amountCents, 0),
      };
      const r = cashFlow(categories, txs, "2030-12-01", "2030-12-31");
      expect(r.incomeCents).toBe(expected.income);
      expect(r.expenseCents).toBe(expected.expense);
    }
  });
});

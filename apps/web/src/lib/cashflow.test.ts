import type { Category, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { cashFlow } from "./cashflow.ts";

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
    expect(d.savingsRate).toBe(-2);
  });
  it("handles no income", () => {
    expect(cashFlow(categories, [], "2030-12-01", "2030-12-31").savingsRate).toBe(0);
  });
});

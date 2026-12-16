import type { Category, IsoDate, Snapshot, Transaction } from "@finances/core";
import { cashFlowViews, cashFlow as coreCashFlow } from "@finances/core";
import { describe, expect, it } from "vitest";
import { incomeActivity, upcomingBills } from "./cashflow.ts";
import { brandSnapshot } from "./merchant.ts";

const snapshotOf = (
  categories: Category[],
  transactions: Transaction[],
  asOf: IsoDate,
): Snapshot => ({
  asOf,
  accounts: [],
  categories,
  transactions,
  budget: [],
  recurring: [],
  goals: [],
  rules: [],
  holdings: [],
});

const cashFlow = (
  categories: Category[],
  transactions: Transaction[],
  from: IsoDate,
  to: IsoDate,
) => coreCashFlow(snapshotOf(categories, transactions, to), from, to);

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
    expect(col(1)).toEqual(["Money in"]);
    expect(col(2)).toEqual(["Housing", "Living", "Uncategorized", "Saved"]);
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
  it("adds a from savings source when a closed period spends more than it earned", () => {
    const d = cashFlow(
      categories,
      [tx("pay", 1000), tx("rent", -3000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(d.netCents).toBe(-2000);
    expect(d.nodes.some((n) => n.label === "From savings" && n.col === 0)).toBe(true);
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
        { ...tx("food", -30000), merchant: "Online Transfer to Savings" },
        { ...tx("food", -5000), merchant: "Corner Market" },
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
  it("counts uncategorized spending and leaves uncategorized deposits out of income", () => {
    const r = cashFlow(
      cats,
      [withMerchant("Friend repays dinner", 4000), tx("pay", 100000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.incomeCents).toBe(100000);
    expect(r.nodes.some((n) => n.kind === "income" && n.label === "Uncategorized")).toBe(false);
    expect(r.expenseCents).toBe(-4000);
  });
});

describe("totals net refunds against spending", () => {
  it("nets a refund that exceeds its category spending", () => {
    const r = cashFlow(
      categories,
      [tx("pay", 100000), tx("food", -10000), tx("fun", -3000), tx("fun", 5000)],
      "2030-12-01",
      "2030-12-31",
    );
    expect(r.expenseCents).toBe(8000);
    expect(r.netCents).toBe(92000);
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
        income: txs.filter((t) => kind(t) === "income").reduce((s, t) => s + t.amountCents, 0),
        expense: -txs
          .filter((t) => kind(t) === "expense" || !t.categoryId)
          .reduce((s, t) => s + t.amountCents, 0),
      };
      const r = cashFlow(categories, txs, "2030-12-01", "2030-12-31");
      expect(r.incomeCents).toBe(expected.income);
      expect(r.expenseCents).toBe(expected.expense);
    }
  });
});

describe("cash flow views before income lands", () => {
  const history = [tx("pay", 900000, "2030-10-05"), tx("pay", 900000, "2030-11-05")];
  const midMonth = [
    ...history,
    tx("rent", -120000, "2030-12-03"),
    tx("food", -30000, "2030-12-04"),
  ];
  const stream = {
    id: "s",
    merchant: "Employer",
    cadence: "monthly" as const,
    amountCents: 900000,
    accountId: null,
    categoryId: "pay",
    lastDate: "2030-11-15",
    nextDate: "2030-12-15",
  };
  const views = (snapshot: Snapshot) =>
    cashFlowViews(snapshot, "2030-12-01", "2030-12-31", "2030-12-10");

  it("draws the shortfall as From savings and drops the savings rate", () => {
    const { soFar } = views(snapshotOf(categories, midMonth, "2030-12-10"));
    expect(soFar.headline.ratePercent).toBeNull();
    expect(soFar.nodes.some((n) => n.label === "Expected income")).toBe(false);
    expect(soFar.nodes.find((n) => n.id === "fromSavings")?.valueCents).toBe(150000);
    expect(soFar.headline.spentCents).toBe(150000);
  });

  it("draws the paycheck still due in So far as expected, and counts it only in Projected", () => {
    const { soFar, projected } = views({
      ...snapshotOf(categories, midMonth, "2030-12-10"),
      recurring: [stream],
    });
    expect(soFar.headline.incomeCents).toBe(0);
    expect(soFar.nodes.find((n) => n.id === "inc:pay")).toMatchObject({
      projectedCents: 900000,
      landedCents: 0,
    });
    expect(projected.headline.incomeCents).toBe(900000);
  });

  it("shows no rate for a period with no income", () => {
    const v = cashFlowViews(
      snapshotOf(categories, [], "2031-12-31"),
      "2031-01-01",
      "2031-12-31",
      "2031-06-01",
    );
    expect(v.soFar.headline.ratePercent).toBeNull();
  });
});

describe("panel rows without spending", () => {
  const snap = brandSnapshot(
    snapshotOf(
      categories,
      [tx("pay", 500000), tx(null, 2000), tx("pay", 900, "2030-11-02")],
      "2030-12-10",
    ),
  );
  it("lists the deposits behind an income node", () => {
    expect(incomeActivity(snap, "inc:pay", "2030-12-01", "2030-12-31")).toHaveLength(1);
    expect(incomeActivity(snap, "inc:Uncategorized", "2030-12-01", "2030-12-31")).toHaveLength(1);
  });
  it("lists the bills still due in the period", () => {
    const recurring = [
      {
        id: "s",
        merchant: "Fastlane Internet",
        cadence: "monthly",
        amountCents: -5500,
        accountId: "a",
        categoryId: "rent",
        lastDate: "2030-11-19",
        nextDate: "2030-12-19",
      },
    ] as Snapshot["recurring"];
    const due = upcomingBills({ recurring }, "rent", "2030-12-10", "2030-12-31");
    expect(due.map((b) => b.merchant)).toEqual(["Fastlane Internet"]);
    expect(upcomingBills({ recurring }, "food", "2030-12-10", "2030-12-31")).toEqual([]);
  });
});

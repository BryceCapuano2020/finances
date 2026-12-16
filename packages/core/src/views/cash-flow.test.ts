import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { category, stream, tx } from "../insights/testkit.ts";
import { cashFlowViews } from "./cash-flow.ts";

const snapshot = ledger({
  asOf: "2026-12-15",
  categories: [
    category({ id: "dining", group: "Food", variability: "flexible" }),
    category({ id: "pay", kind: "income", group: "Income" }),
  ],
  transactions: [
    tx({
      id: "p1",
      amountCents: 500050,
      categoryId: "pay",
      date: "2026-12-01",
      merchant: "Employer",
    }),
    spend("d1", "2026-12-02", 12049, "dining"),
    spend("d2", "2026-12-03", 25050, "dining"),
  ],
});

describe("cashFlowViews", () => {
  const views = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15");

  it("gives every chart link its own amount and share of income", () => {
    const { chart } = views.soFar;
    const food = chart.links.find((l) => l.target === "group:Food");
    expect(food?.shownCents).toBe(37100);
    expect(food?.sharePercent).toBe(7);
    const saved = chart.links.find((l) => l.target === "saved");
    expect(saved?.shownCents).toBe(463000);
    expect(saved?.sharePercent).toBe(93);
  });

  it("shows landed figures on So far links while an expected paycheck is still ahead", () => {
    const ahead = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 300000, categoryId: "pay", date: "2026-12-01" }),
        spend("d1", "2026-12-02", 50000, "dining"),
      ],
      recurring: [
        stream({
          id: "s1",
          merchant: "Employer",
          amountCents: 300000,
          categoryId: "pay",
          nextDate: "2026-12-20",
        }),
      ],
    });
    const { soFar } = cashFlowViews(ahead, "2026-12-01", "2026-12-31", "2026-12-15");
    const into = soFar.chart.links.filter((l) => l.target === "group:Food" || l.target === "saved");
    expect(soFar.headline.incomeCents).toBe(300000);
    expect(into.reduce((t, l) => t + l.shownCents, 0)).toBe(300000);
    const fromPay = soFar.chart.links.filter((l) => l.source === "inc:pay");
    expect(fromPay.reduce((t, l) => t + l.shownCents, 0)).toBe(300000);
  });

  it("draws no hub for one income node", () => {
    expect(views.soFar.chart.nodes.some((n) => n.kind === "hub")).toBe(false);
  });

  it("rounds the headline once from exact cents", () => {
    const { headline } = views.soFar;
    expect(headline.incomeCents).toBe(500100);
    expect(headline.spentCents).toBe(37100);
    expect(headline.savedCents).toBe(463000);
    expect(headline.ratePercent).toBe(93);
  });

  it("shows the headline figures the chart nodes show", () => {
    const { headline, nodes } = views.soFar;
    const sum = (kind: string) =>
      nodes.filter((n) => n.kind === kind).reduce((t, n) => t + n.valueCents, 0);
    expect(sum("income")).toBe(headline.incomeCents);
    expect(sum("group")).toBe(headline.spentCents);
    expect(nodes.find((n) => n.kind === "saved")?.valueCents).toBe(headline.savedCents);
  });

  it("keeps the money in total off the chart as a second figure", () => {
    expect(views.soFar.nodes.find((n) => n.kind === "hub")?.showValue).toBe(false);
  });

  it("projected mode headline matches its own nodes", () => {
    const { headline, nodes } = views.projected;
    const spent = nodes.filter((n) => n.kind === "group").reduce((t, n) => t + n.valueCents, 0);
    expect(spent).toBe(headline.spentCents);
    expect(headline.spentCents).toBeGreaterThanOrEqual(views.soFar.headline.spentCents);
  });

  it("has no rate without income", () => {
    const none = cashFlowViews(
      ledger({ asOf: "2026-12-15" }),
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    );
    expect(none.soFar.headline.ratePercent).toBeNull();
  });
});

describe("cashFlowViews expected income", () => {
  const due = ledger({
    ...snapshot,
    recurring: [
      stream({
        id: "s-pay",
        categoryId: "pay",
        merchant: "Employer",
        amountCents: 500050,
        lastDate: "2026-12-01",
        nextDate: "2026-12-20",
      }),
    ],
  });
  const views = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");

  it("so far keeps the paycheck still due on the income node", () => {
    const node = views.soFar.nodes.find((n) => n.kind === "income");
    expect(node?.projectedCents).toBe(500100);
    expect(node?.valueCents).toBe(1000100);
  });

  it("so far gives the landed part of the income node", () => {
    const node = views.soFar.nodes.find((n) => n.kind === "income");
    expect(node?.landedCents).toBe(500100);
    const saved = views.soFar.nodes.find((n) => n.kind === "saved");
    expect(saved?.landedCents).toBe(views.soFar.headline.savedCents);
  });

  it("so far headline counts only income that landed", () => {
    expect(views.soFar.headline.incomeCents).toBe(500100);
  });
});

describe("cashFlowViews So far labels", () => {
  const due = ledger({
    ...snapshot,
    recurring: [
      stream({
        id: "s-pay",
        categoryId: "pay",
        merchant: "Employer",
        amountCents: 500050,
        lastDate: "2026-12-01",
        nextDate: "2026-12-20",
      }),
    ],
  });
  const { soFar } = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");
  const shown = (kind: string) =>
    soFar.nodes.filter((n) => n.kind === kind).map((n) => n.landedCents);

  it("every labelled figure equals the headline", () => {
    expect(shown("income")).toEqual([soFar.headline.incomeCents]);
    expect(shown("saved")).toEqual([soFar.headline.savedCents]);
    expect(shown("hub")).toEqual([soFar.headline.incomeCents]);
  });

  it("keeps the expected part drawn and named", () => {
    const income = soFar.nodes.find((n) => n.kind === "income");
    expect(income?.projectedCents).toBe(500100);
  });

  it("does not hide From savings when only the expected paycheck covers spending", () => {
    const short = ledger({
      ...due,
      transactions: [
        tx({ id: "p1", amountCents: 10000, categoryId: "pay", date: "2026-12-01" }),
        spend("d1", "2026-12-02", 50000, "dining"),
      ],
    });
    const view = cashFlowViews(short, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    expect(view.nodes.find((n) => n.kind === "fromSavings")?.landedCents).toBe(40000);
    expect(view.nodes.find((n) => n.kind === "saved")).toBeUndefined();
    expect(view.nodes.find((n) => n.kind === "income")?.projectedCents).toBe(0);
  });

  it("gives each node the figures its panel shows", () => {
    const { nodes } = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    const dining = nodes.find((n) => n.id === "cat:dining");
    expect(dining?.panelCents).toBe(dining?.valueCents);
    expect(dining?.panelUsualCents).toBeNull();
  });

  it("negates a net-in node for its panel and hides a usual equal to the average", () => {
    const refund = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 500000, categoryId: "pay", date: "2026-12-01" }),
        tx({ id: "r1", amountCents: 8000, categoryId: "dining", date: "2026-12-02" }),
      ],
    });
    const net = cashFlowViews(refund, "2026-12-01", "2026-12-31", "2026-12-15").soFar.nodes.find(
      (n) => n.kind === "netIn",
    );
    expect(net?.valueCents).toBe(8000);
    expect(net?.panelCents).toBe(-8000);
  });
});

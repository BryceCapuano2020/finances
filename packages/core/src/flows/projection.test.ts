import { describe, expect, it } from "vitest";
import { category, stream, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";
import { upcomingPaychecks } from "./paychecks.ts";

const categories = [
  category({ id: "pay", name: "Pay", group: "Income", kind: "income" }),
  category({ id: "food", name: "Food", group: "Living", variability: "flexible" }),
  category({ id: "rent", name: "Rent", group: "Housing", variability: "fixed" }),
];

const paychecks = [
  tx({
    id: "p1",
    categoryId: "pay",
    merchant: "Acme Payroll",
    amountCents: 100000,
    date: "2030-11-04",
  }),
  tx({
    id: "p2",
    categoryId: "pay",
    merchant: "Acme Payroll",
    amountCents: 100000,
    date: "2030-11-18",
  }),
  tx({
    id: "p3",
    categoryId: "pay",
    merchant: "Acme Payroll",
    amountCents: 100000,
    date: "2030-12-02",
  }),
];
const snap = (transactions: ReturnType<typeof tx>[], extra = {}) =>
  withSnapshot({ asOf: "2030-12-10", categories, transactions, ...extra });
const options = { today: "2030-12-10", projected: true };

describe("upcomingPaychecks", () => {
  it("steps a detected biweekly pay forward to the end of the period", () => {
    const dates = upcomingPaychecks(snap(paychecks), "2030-12-10", "2030-12-31").map((p) => p.date);
    expect(dates).toEqual(["2030-12-16", "2030-12-30"]);
  });

  it("needs three paychecks in a regular rhythm", () => {
    expect(upcomingPaychecks(snap(paychecks.slice(1)), "2030-12-10", "2030-12-31")).toEqual([]);
    const odd = [
      paychecks[0],
      { ...paychecks[1], date: "2030-11-25" },
      paychecks[2],
    ] as typeof paychecks;
    expect(upcomingPaychecks(snap(odd), "2030-12-10", "2030-12-31")).toEqual([]);
  });

  it("stops when pay has not landed for more than two cycles", () => {
    expect(upcomingPaychecks(snap(paychecks), "2031-02-10", "2031-02-28")).toEqual([]);
  });

  it("skips pay that a recurring stream already schedules", () => {
    const s = snap(paychecks, {
      recurring: [
        stream({
          id: "s",
          merchant: "Acme Payroll",
          cadence: "biweekly",
          amountCents: 100000,
          categoryId: "pay",
          lastDate: "2030-12-02",
          nextDate: "2030-12-16",
        }),
      ],
    });
    expect(upcomingPaychecks(s, "2030-12-10", "2030-12-31")).toEqual([]);
  });
});

describe("projected cash flow", () => {
  it("adds the remaining paydays to income and savings", () => {
    const flow = cashFlow(snap(paychecks), "2030-12-01", "2030-12-31", options);
    expect(flow.incomeCents).toBe(300000);
    expect(flow.nodes.find((n) => n.id === "inc:pay")).toMatchObject({
      valueCents: 300000,
      projectedCents: 200000,
    });
  });

  it("leaves paydays out when the view is not projected", () => {
    const flow = cashFlow(snap(paychecks), "2030-12-01", "2030-12-31", { today: "2030-12-10" });
    expect(flow.incomeCents).toBe(100000);
  });

  it("shows no expected income when nothing is scheduled", () => {
    const flow = cashFlow(
      snap([tx({ id: "w", categoryId: "food", amountCents: -9000, date: "2030-12-04" })]),
      "2030-12-01",
      "2030-12-31",
      options,
    );
    expect(flow.nodes.some((n) => n.label === "Expected income")).toBe(false);
    expect(flow.nodes.find((n) => n.id === "fromSavings")?.valueCents).toBe(9000);
  });
});

describe("plan", () => {
  it("keeps a category planned at zero as a zero node", () => {
    const rows = [tx({ id: "w", categoryId: "food", amountCents: -9000, date: "2030-12-04" })];
    const flow = cashFlow(snap(rows), "2030-12-01", "2030-12-31", {
      ...options,
      plan: { food: 0 },
    });
    expect(flow.nodes.find((n) => n.id === "cat:food")?.valueCents).toBe(0);
    expect(flow.expenseCents).toBe(0);
  });
});

describe("usual in a projected view", () => {
  const history = [
    tx({ id: "h1", categoryId: "food", amountCents: -30000, date: "2030-10-10" }),
    tx({ id: "h2", categoryId: "food", amountCents: -30000, date: "2030-11-10" }),
    tx({ id: "n", categoryId: "food", amountCents: -5000, date: "2030-12-02" }),
  ];
  it("compares month to date spend with usual to date, projected or not", () => {
    const run = (projected: boolean) =>
      cashFlow(snap(history), "2030-12-01", "2030-12-31", { today: "2030-12-16", projected });
    const usual = (f: ReturnType<typeof run>) =>
      f.nodes.find((n) => n.id === "cat:food")?.usualCents;
    expect(usual(run(true))).toBe(Math.round((30000 * 16) / 31));
    expect(usual(run(false))).toBe(usual(run(true)));
  });
});

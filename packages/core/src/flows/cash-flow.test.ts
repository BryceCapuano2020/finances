import { describe, expect, it } from "vitest";
import type { RecurringStream } from "../domain.ts";
import { account, category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";

const categories = [
  category({ id: "pay", name: "Pay", group: "Income", kind: "income" }),
  category({ id: "food", name: "Food", group: "Living" }),
  category({ id: "xfer", kind: "transfer" }),
];

const snap = (transactions: ReturnType<typeof tx>[], extra = {}) =>
  withSnapshot({ categories, transactions, ...extra });

describe("cashFlow", () => {
  it("is empty for an empty snapshot", () => {
    const flow = cashFlow(emptySnapshot(), "2026-12-01", "2026-12-31");
    expect(flow).toMatchObject({ incomeCents: 0, expenseCents: 0, netCents: 0, savingsRate: 0 });
    expect(flow.nodes).toEqual([]);
  });

  it("sums income and spending in the range, netting refunds", () => {
    const flow = cashFlow(
      snap([
        tx({ id: "a", categoryId: "pay", amountCents: 100000 }),
        tx({ id: "b", categoryId: "food", amountCents: -20000 }),
        tx({ id: "c", categoryId: "food", amountCents: 5000 }),
        tx({ id: "d", categoryId: "food", amountCents: -999, date: "2026-11-30" }),
      ]),
      "2026-12-01",
      "2026-12-31",
    );
    expect(flow).toMatchObject({ incomeCents: 100000, expenseCents: 15000, netCents: 85000 });
    expect(flow.links.every((l) => l.valueCents > 0)).toBe(true);
  });

  it("leaves out transfer pairs and folds confirmed paybacks", () => {
    const accounts = [
      account({ id: "chk" }),
      account({ id: "card", type: "credit" }),
      account({ id: "v", institution: "Venmo" }),
    ];
    const flow = cashFlow(
      snap(
        [
          tx({ id: "c", accountId: "chk", categoryId: "food", amountCents: -10000 }),
          tx({ id: "p", accountId: "v", categoryId: "pay", amountCents: 4000 }),
          tx({
            id: "o",
            accountId: "chk",
            amountCents: -50000,
            providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
          }),
          tx({ id: "i", accountId: "card", amountCents: 50000 }),
        ],
        { accounts, paybackLinks: [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }] },
      ),
      "2026-12-01",
      "2026-12-31",
    );
    expect(flow).toMatchObject({ incomeCents: 0, expenseCents: 6000 });
  });

  it("counts the same rows as the budget", () => {
    const flow = cashFlow(
      snap([
        tx({ id: "a", categoryId: "food", amountCents: -3000 }),
        tx({ id: "pending", categoryId: "food", amountCents: -7000, pending: true }),
        tx({
          id: "person",
          categoryId: "food",
          amountCents: -9000,
          providerCategory: "TRANSFER_OUT_OTHER_TRANSFER_OUT",
        }),
        tx({
          id: "atm",
          categoryId: "food",
          amountCents: -2000,
          providerCategory: "TRANSFER_OUT_WITHDRAWAL",
        }),
      ]),
      "2026-12-01",
      "2026-12-31",
    );
    expect(flow.expenseCents).toBe(12000);
  });

  it("keeps a refund larger than spending out and counts the outflows", () => {
    const flow = cashFlow(
      snap([
        tx({ id: "a", categoryId: "pay", amountCents: 100000 }),
        tx({ id: "b", categoryId: "food", amountCents: -3000 }),
        tx({ id: "r", categoryId: "food", amountCents: 20000 }),
      ]),
      "2026-12-01",
      "2026-12-31",
    );
    expect(flow).toMatchObject({ incomeCents: 100000, expenseCents: 3000, netCents: 97000 });
  });

  it("skips transactions marked not to count as spending", () => {
    const flow = cashFlow(
      snap([
        tx({ id: "a", categoryId: "food", amountCents: -3000 }),
        tx({ id: "b", categoryId: "food", amountCents: 9000, countAsSpending: false }),
      ]),
      "2026-12-01",
      "2026-12-31",
    );
    expect(flow.expenseCents).toBe(3000);
  });

  describe("net per category", () => {
    const categories2 = [
      ...categories,
      category({ id: "other", name: "Other", group: "Living" }),
      category({ id: "shop", name: "Shopping", group: "Fun" }),
    ];
    const extra = { categories: categories2 };
    const credits = [
      tx({ id: "o", categoryId: "shop", amountCents: -10000, date: "2026-12-02" }),
      tx({ id: "c1", categoryId: "shop", amountCents: 6000, date: "2026-12-20" }),
      tx({ id: "c2", categoryId: "shop", amountCents: 6000, date: "2026-12-21" }),
      tx({ id: "w", categoryId: "other", amountCents: -3000 }),
      tx({ id: "p", categoryId: "pay", amountCents: 50000 }),
    ];
    const run = (rows: ReturnType<typeof tx>[], options = {}) =>
      cashFlow(snap(rows, extra), "2026-12-01", "2026-12-31", options);
    const out = (flow: ReturnType<typeof cashFlow>, id: string) =>
      flow.links.filter((l) => l.source === id).reduce((s, l) => s + l.valueCents, 0);
    const into = (flow: ReturnType<typeof cashFlow>, id: string) =>
      flow.links.filter((l) => l.target === id).reduce((s, l) => s + l.valueCents, 0);

    it("shows a category that nets positive on the left as net in, apart from income", () => {
      const flow = run(credits);
      const netIn = flow.nodes.find((n) => n.id === "in:shop");
      expect(netIn).toMatchObject({ col: 0, kind: "netIn", label: "Shopping", valueCents: 2000 });
      expect(flow.nodes.some((n) => n.id === "cat:shop")).toBe(false);
      expect(flow.incomeCents).toBe(50000);
      expect(flow.expenseCents).toBe(1000);
    });

    it("names the center Money in and balances it", () => {
      const flow = run(credits);
      const hub = flow.nodes.find((n) => n.id === "hub");
      expect(hub).toMatchObject({ label: "Money in", valueCents: 52000 });
      expect(into(flow, "hub")).toBe(out(flow, "hub"));
    });

    it("gives Saved its own band next to the groups", () => {
      const flow = run(credits);
      expect(flow.nodes.find((n) => n.id === "saved")).toMatchObject({
        col: 2,
        kind: "saved",
        valueCents: 49000,
      });
    });

    it("keeps paybacks inside their category, never as income", () => {
      const flow = run([
        tx({ id: "d", categoryId: "food", amountCents: -20000 }),
        tx({ id: "v", categoryId: "food", amountCents: 8000 }),
        tx({ id: "p", categoryId: "pay", amountCents: 50000 }),
      ]);
      expect(flow.nodes.find((n) => n.id === "cat:food")?.valueCents).toBe(12000);
      expect(flow.nodes.filter((n) => n.col === 0).map((n) => n.label)).toEqual(["Pay"]);
    });

    it("shows the shortfall as From savings once the period is closed", () => {
      const flow = run([tx({ id: "w", categoryId: "other", amountCents: -3000 })], {
        today: "2027-01-05",
      });
      expect(flow.nodes.find((n) => n.id === "fromSavings")).toMatchObject({
        col: 0,
        valueCents: 3000,
      });
      expect(flow.nodes.some((n) => n.id === "expected")).toBe(false);
      expect(into(flow, "hub")).toBe(out(flow, "hub"));
    });

    it("draws the shortfall as expected income while the period is open", () => {
      const flow = run([tx({ id: "w", categoryId: "other", amountCents: -3000 })], {
        today: "2026-12-10",
      });
      expect(flow.nodes.find((n) => n.id === "expected")).toMatchObject({
        kind: "expected",
        valueCents: 3000,
      });
      expect(flow.nodes.some((n) => n.id === "fromSavings")).toBe(false);
    });

    it("equals the spent figure in the groups and the savings", () => {
      const flow = run(credits);
      const groups = flow.nodes.filter((n) => n.kind === "group");
      const saved = flow.nodes.find((n) => n.id === "saved")?.valueCents ?? 0;
      const netIn = 2000;
      expect(groups.reduce((s, n) => s + n.valueCents, 0) - netIn).toBe(flow.expenseCents);
      expect(saved).toBe(flow.incomeCents - flow.expenseCents);
    });

    it("lists each category under its group", () => {
      const flow = run(credits);
      expect(flow.nodes.find((n) => n.id === "cat:other")).toMatchObject({
        col: 3,
        parent: "group:Living",
        categoryId: "other",
      });
    });
  });

  describe("projected rest of the month", () => {
    const stream = (over: Partial<RecurringStream>): RecurringStream => ({
      id: "s",
      merchant: "Landlord",
      cadence: "monthly",
      amountCents: -90000,
      accountId: null,
      categoryId: "food",
      lastDate: "2026-11-20",
      nextDate: "2026-12-20",
      ...over,
    });
    const rows = [
      tx({ id: "a", categoryId: "food", amountCents: -10000, date: "2026-12-03" }),
      tx({ id: "p", categoryId: "pay", amountCents: 100000, date: "2026-12-01" }),
    ];
    const project = (recurring: RecurringStream[]) =>
      cashFlow(snap(rows, { recurring }), "2026-12-01", "2026-12-31", {
        today: "2026-12-10",
        projected: true,
      });

    it("adds upcoming bills and the next paycheck as projected amounts", () => {
      const flow = project([
        stream({}),
        stream({
          id: "i",
          merchant: "Employer",
          amountCents: 100000,
          categoryId: "pay",
          nextDate: "2026-12-15",
        }),
      ]);
      expect(flow.nodes.find((n) => n.id === "cat:food")).toMatchObject({
        valueCents: 100000,
        projectedCents: 90000,
      });
      expect(flow.nodes.find((n) => n.id === "inc:pay")).toMatchObject({
        valueCents: 200000,
        projectedCents: 100000,
      });
    });

    it("leaves bills before today and after the period out", () => {
      const flow = project([
        stream({ nextDate: "2026-12-05" }),
        stream({ id: "z", nextDate: "2027-01-02" }),
      ]);
      expect(flow.nodes.find((n) => n.id === "cat:food")?.projectedCents).toBe(0);
    });

    it("adds nothing without the projected option", () => {
      const flow = cashFlow(snap(rows, { recurring: [stream({})] }), "2026-12-01", "2026-12-31", {
        today: "2026-12-10",
      });
      expect(flow.nodes.find((n) => n.id === "cat:food")?.valueCents).toBe(10000);
    });
  });
});

describe("plan", () => {
  const rows = [
    tx({ id: "a", categoryId: "food", amountCents: -10000 }),
    tx({ id: "p", categoryId: "pay", amountCents: 100000 }),
  ];
  it("replaces a category net and moves Saved with it", () => {
    const flow = cashFlow(snap(rows), "2026-12-01", "2026-12-31", { plan: { food: 4000 } });
    expect(flow.nodes.find((n) => n.id === "cat:food")?.valueCents).toBe(4000);
    expect(flow.expenseCents).toBe(4000);
    expect(flow.nodes.find((n) => n.id === "saved")?.valueCents).toBe(96000);
  });
  it("drops a category planned at zero", () => {
    const flow = cashFlow(snap(rows), "2026-12-01", "2026-12-31", { plan: { food: 0 } });
    expect(flow.nodes.some((n) => n.id === "cat:food")).toBe(false);
  });
});

describe("usual", () => {
  const history = [
    tx({ id: "h1", categoryId: "food", amountCents: -30000, date: "2026-10-10" }),
    tx({ id: "h2", categoryId: "food", amountCents: -30000, date: "2026-11-10" }),
    tx({ id: "n", categoryId: "food", amountCents: -5000, date: "2026-12-02" }),
  ];
  it("carries the usual month to date for the open month and the full usual once projected", () => {
    const so = cashFlow(snap(history), "2026-12-01", "2026-12-31", { today: "2026-12-16" });
    const full = cashFlow(snap(history), "2026-12-01", "2026-12-31", {
      today: "2026-12-16",
      projected: true,
    });
    const usual = (f: typeof so) => f.nodes.find((n) => n.id === "cat:food")?.usualCents;
    expect(usual(full)).toBe(30000);
    expect(usual(so)).toBe(Math.round((30000 * 16) / 31));
  });
  it("is null without history", () => {
    const flow = cashFlow(snap([history[2] as never]), "2026-12-01", "2026-12-31", {
      today: "2026-12-16",
    });
    expect(flow.nodes.find((n) => n.id === "cat:food")?.usualCents).toBeNull();
  });
});

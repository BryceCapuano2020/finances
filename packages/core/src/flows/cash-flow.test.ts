import { describe, expect, it } from "vitest";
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

  describe("net-negative categories", () => {
    const credits = [
      tx({ id: "o", categoryId: "food", amountCents: -10000, date: "2026-12-02" }),
      tx({ id: "c1", categoryId: "food", amountCents: 6000, date: "2026-12-20" }),
      tx({ id: "c2", categoryId: "food", amountCents: 6000, date: "2026-12-21" }),
      tx({ id: "w", categoryId: "other", amountCents: -3000 }),
    ];
    const extra = { categories: [...categories, category({ id: "other", name: "Other" })] };
    const out = (flow: ReturnType<typeof cashFlow>, id: string) =>
      flow.links.filter((l) => l.source === id).reduce((s, l) => s + l.valueCents, 0);
    const into = (flow: ReturnType<typeof cashFlow>, id: string) =>
      flow.links.filter((l) => l.target === id).reduce((s, l) => s + l.valueCents, 0);

    it("nets the credit into other spending so the hub equals what was spent", () => {
      const flow = cashFlow(snap(credits, extra), "2026-12-01", "2026-12-31");
      const deficit = flow.nodes.find((n) => n.id === "deficit");
      expect(flow.expenseCents).toBe(1000);
      expect(deficit?.valueCents).toBe(1000);
      expect(into(flow, "hub")).toBe(out(flow, "hub"));
      expect(flow.nodes.some((n) => n.col === 0 && n.label === "Food")).toBe(false);
    });

    it("labels the hub Spending when income is zero", () => {
      const flow = cashFlow(snap(credits, extra), "2026-12-01", "2026-12-31");
      expect(flow.nodes.find((n) => n.id === "hub")?.label).toBe("Spending");
    });

    it("keeps the hub label Income when there is income", () => {
      const flow = cashFlow(
        snap([...credits, tx({ id: "p", categoryId: "pay", amountCents: 50000 })], extra),
        "2026-12-01",
        "2026-12-31",
      );
      expect(flow.nodes.find((n) => n.id === "hub")?.label).toBe("Income");
    });
  });
});

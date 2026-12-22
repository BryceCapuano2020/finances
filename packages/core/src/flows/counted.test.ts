import { describe, expect, it } from "vitest";
import { spentInRange } from "../budget/spend.ts";
import type { Transaction } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { countedTransactions } from "./counted.ts";

describe("countedTransactions", () => {
  it("drops a pending row that a posted row replaced, on every call", () => {
    const s = withSnapshot({
      transactions: [
        tx({ id: "pending", pending: true, amountCents: -500 }),
        tx({ id: "posted", date: "2026-12-02", amountCents: -500 }),
      ],
    });
    const ids = () => countedTransactions(s, true).map((t) => t.id);
    expect(ids()).toEqual(["posted"]);
    expect(ids()).toEqual(["posted"]);
  });

  it("sees a changed row list and keeps pending out unless asked", () => {
    const s = withSnapshot({ transactions: [tx({ id: "a", pending: true })] });
    expect(countedTransactions(s)).toEqual([]);
    expect(countedTransactions(s, true).map((t) => t.id)).toEqual(["a"]);
    const next = { ...s, transactions: [tx({ id: "b" })] };
    expect(countedTransactions(next).map((t) => t.id)).toEqual(["b"]);
  });

  it("hands each caller its own array", () => {
    const s = withSnapshot({ transactions: [tx({ id: "a" }), tx({ id: "b" })] });
    countedTransactions(s).reverse();
    expect(countedTransactions(s).map((t) => t.id)).toEqual(["a", "b"]);
  });
});

describe("a payment to or from a person", () => {
  const categories = [
    category({ id: "food" }),
    category({ id: "gifts" }),
    category({ id: "pay", kind: "income" }),
    category({ id: "moves", kind: "transfer" }),
  ];
  const paid = (id: string, categoryId: string | null, amountCents = -5000): Transaction =>
    tx({ id, categoryId, amountCents, providerCategory: "TRANSFER_OUT_OTHER_TRANSFER_OUT" });
  const got = (id: string, categoryId: string | null, amountCents = 3000): Transaction =>
    tx({ id, categoryId, amountCents, providerCategory: "TRANSFER_IN_OTHER_TRANSFER_IN" });
  const charge = (id: string, categoryId: string, amountCents: number): Transaction =>
    tx({ id, categoryId, amountCents });
  const ledger = (transactions: Transaction[], links: [string, string][] = []) =>
    withSnapshot({
      categories,
      transactions,
      paybackLinks: links.map(([chargeId, paybackId], i) => ({
        id: `l${i}`,
        chargeId,
        paybackId,
        confirmed: true,
      })),
    });
  const counted = (s: ReturnType<typeof ledger>) =>
    countedTransactions(s).map((t) => [t.id, t.amountCents]);
  const spent = (s: ReturnType<typeof ledger>) => spentInRange(s, "2026-12-01", "2026-12-31");

  it("counts a share paid out under its spending category", () => {
    const s = ledger([paid("share", "food")]);
    expect(counted(s)).toEqual([["share", -5000]]);
    expect(spent(s)).toBe(5000);
  });

  it("lets a payback in lower its spending category", () => {
    const s = ledger([charge("dinner", "food", -8000), got("back", "food")]);
    expect(spent(s)).toBe(5000);
  });

  it("counts money from a person filed as income", () => {
    expect(counted(ledger([got("gig", "pay")]))).toEqual([["gig", 3000]]);
  });

  it("nets a linked payback once, not again as a filed row", () => {
    const s = ledger([charge("dinner", "food", -8000), got("back", "food")], [["dinner", "back"]]);
    expect(counted(s)).toEqual([["dinner", -5000]]);
    expect(spent(s)).toBe(5000);
  });

  it("nets one payback split over two charges once", () => {
    const s = ledger(
      [charge("dinner", "food", -2000), charge("present", "gifts", -4000), got("back", "food")],
      [
        ["dinner", "back"],
        ["present", "back"],
      ],
    );
    expect(counted(s)).toEqual([
      ["dinner", 0],
      ["present", -3000],
    ]);
    expect(spent(s)).toBe(3000);
  });

  it("does not count without a category, or with an unknown or transfer one", () => {
    const s = ledger([
      paid("none", null),
      got("in", null),
      paid("gone", "deleted"),
      paid("moved", "moves"),
    ]);
    expect(counted(s)).toEqual([]);
    expect(spent(s)).toBe(0);
  });

  it("keeps an excluded one out", () => {
    const s = ledger([{ ...paid("share", "food"), countAsSpending: false }]);
    expect(counted(s)).toEqual([]);
  });
});

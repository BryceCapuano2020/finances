import { describe, expect, it } from "vitest";
import { tx, withSnapshot } from "../insights/testkit.ts";
import { countedTransactions, isPersonTransfer } from "./counted.ts";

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

describe("isPersonTransfer", () => {
  it("is true for a person payment and false for income and own-account moves", () => {
    const person = tx({
      id: "a",
      amountCents: 4_000,
      providerCategory: "TRANSFER_IN_OTHER_TRANSFER_IN",
    });
    const payroll = tx({ id: "b", amountCents: 320_000, providerCategory: "INCOME_WAGES" });
    const own = tx({
      id: "c",
      amountCents: 5_000,
      providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER",
    });
    expect([person, payroll, own].map(isPersonTransfer)).toEqual([true, false, false]);
  });
});

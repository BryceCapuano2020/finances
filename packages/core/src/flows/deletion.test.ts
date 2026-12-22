import { describe, expect, it } from "vitest";
import { spentInRange } from "../budget/spend.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";
import { deletionEffects, withoutTransactions } from "./deletion.ts";

const snapshot = withSnapshot({
  asOf: "2030-12-15",
  accounts: [account({ id: "a1" }), account({ id: "a2" })],
  categories: [
    category({ id: "food", name: "Food", group: "Living" }),
    category({ id: "fun", name: "Fun", group: "Living" }),
    category({ id: "xfer", name: "Move", group: "Transfers", kind: "transfer" }),
  ],
  transactions: [
    tx({ id: "dinner", categoryId: "food", amountCents: -9000, date: "2030-12-03" }),
    tx({ id: "back", categoryId: null, amountCents: 3000, date: "2030-12-04" }),
    tx({
      id: "cart",
      categoryId: null,
      amountCents: -5000,
      date: "2030-12-05",
      splits: [
        { categoryId: "food", amountCents: -2000 },
        { categoryId: "fun", amountCents: -3000 },
      ],
    }),
    tx({ id: "out", accountId: "a1", categoryId: null, amountCents: -7000, date: "2030-12-06" }),
    tx({ id: "in", accountId: "a2", categoryId: "food", amountCents: 7000, date: "2030-12-06" }),
  ],
  paybackLinks: [{ id: "l1", chargeId: "dinner", paybackId: "back", confirmed: true }],
  transferPairs: [{ id: "p1", outId: "out", inId: "in", confirmed: true }],
});

const spent = (ids: string[]) => {
  const left = withoutTransactions(snapshot, new Set(ids));
  const total = spentInRange(left, "2030-12-01", "2030-12-31");
  expect(cashFlow(left, "2030-12-01", "2030-12-31").expenseCents).toBe(total);
  return total;
};

describe("withoutTransactions", () => {
  it("leaves every total right after a split, linked or paired row goes", () => {
    expect(spent([])).toBe(6000 + 5000);
    expect(spent(["cart"])).toBe(6000);
    // The payback stays, now an uncategorized credit that lowers spending on its own.
    expect(spent(["dinner"])).toBe(5000 - 3000);
    expect(spent(["back"])).toBe(9000 + 5000);
    // The other half of the transfer is then an ordinary row filed under Food.
    expect(spent(["out"])).toBe(6000 + 5000 - 7000);
  });

  it("drops the links that touched a removed row and keeps the rest", () => {
    const left = withoutTransactions(snapshot, new Set(["back"]));
    expect(left.paybackLinks).toEqual([]);
    expect(left.transferPairs).toEqual(snapshot.transferPairs);
    expect(left.transactions.map((t) => t.id)).toEqual(["dinner", "cart", "out", "in"]);
  });

  it("returns the same snapshot when nothing is removed", () => {
    expect(withoutTransactions(snapshot, new Set())).toBe(snapshot);
  });
});

describe("deletionEffects", () => {
  const row = (id: string) => snapshot.transactions.find((t) => t.id === id) ?? { id };

  it("names what goes with a row", () => {
    expect(deletionEffects(snapshot, row("cart"))).toEqual(["2 split lines"]);
    expect(deletionEffects(snapshot, row("dinner"))).toEqual(["Payback link"]);
    expect(deletionEffects(snapshot, row("back"))).toEqual(["Payback link"]);
    expect(deletionEffects(snapshot, row("in"))).toEqual(["Transfer link"]);
  });

  it("counts several paybacks and says nothing for a plain row", () => {
    const two = {
      ...snapshot,
      paybackLinks: [
        ...(snapshot.paybackLinks ?? []),
        { id: "l2", chargeId: "dinner", paybackId: "x", confirmed: true },
      ],
    };
    expect(deletionEffects(two, row("dinner"))).toEqual(["2 payback links"]);
    expect(deletionEffects({ ...snapshot, paybackLinks: [] }, row("dinner"))).toEqual([]);
  });
});

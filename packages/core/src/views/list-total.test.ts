import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import type { Transaction } from "../domain.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { categoryParts, type ListScope, listTotal } from "./list-total.ts";

const row = (id: string, cents: number, extra: Partial<Transaction> = {}) =>
  tx({ id, date: "2026-12-05", amountCents: cents, categoryId: "food", ...extra });

const books = (...transactions: Transaction[]) =>
  ledger({
    asOf: "2026-12-15",
    accounts: [account({ id: "a1" }), account({ id: "a2" })],
    categories: [
      category({ id: "food", name: "Food" }),
      category({ id: "home", name: "Home" }),
      category({ id: "pay", name: "Paychecks", kind: "income" }),
      category({ id: "moves", name: "Moves", kind: "transfer" }),
    ],
    transactions,
  });

const total = (rows: Transaction[], scope: ListScope = {}, whole = true) =>
  listTotal(books(...rows), rows, scope, { whole });

const spent = (cents: number) => ({ label: "spent", cents });
const received = (cents: number) => ({ label: "received", cents: -cents });

const split = row("s", -9000, {
  splits: [
    { categoryId: "food", amountCents: -6000 },
    { categoryId: "home", amountCents: -3000 },
  ],
});

describe("listTotal", () => {
  it("adds the rows as they are shown, each rounded", () => {
    const rows = [row("a", -140), row("b", -140), row("c", -140)];
    expect(total(rows)).toEqual(spent(300));
    expect(total(rows, {}, false)).toEqual(spent(420));
  });

  it("counts spending with no category, pending spending, and refunds taken away", () => {
    const rows = [
      row("a", -800, { categoryId: null }),
      row("b", -1000, { pending: true }),
      row("c", 500),
    ];
    expect(total(rows)).toEqual(spent(1300));
  });

  it("leaves out income, transfers, excluded rows and unfiled money with people", () => {
    const rows = [
      row("a", -1200),
      row("pay", 250000, { categoryId: "pay" }),
      row("move", -50000, { categoryId: "moves" }),
      row("off", -700, { countAsSpending: false }),
      row("friend", -2000, { categoryId: null, providerCategory: "TRANSFER_OUT_APPS" }),
    ];
    expect(total(rows)).toEqual(spent(1200));
  });

  it("gives no total when nothing found counts", () => {
    expect(total([row("move", -50000, { categoryId: "moves" })])).toBeNull();
    expect(total([row("move", 50000, { categoryId: "moves" })])).toBeNull();
    expect(total([row("move", -50000, { categoryId: "moves" })], { direction: "out" })).toBeNull();
    expect(total([])).toBeNull();
    expect(total([], { direction: "in" })).toBeNull();
  });

  it("says received when everything found is money in", () => {
    const rows = [row("pay", 250000, { categoryId: "pay" }), row("back", 500)];
    expect(total(rows)).toEqual(received(250500));
  });

  it("says received under the money in filter, excluded and transfers left out", () => {
    const rows = [
      row("a", 4000),
      row("off", 700, { countAsSpending: false }),
      row("move", 900, { categoryId: "moves" }),
    ];
    expect(total(rows, { direction: "in" })).toEqual(received(4000));
  });

  it("counts a waiting copy once, on the posted row", () => {
    const pair = (cents: number) => [
      row("p", cents, { pending: true, date: "2026-12-04" }),
      row("q", cents),
    ];
    expect(total(pair(-1400))).toEqual(spent(1400));
    expect(total(pair(1400))).toEqual(received(1400));
  });

  it("counts only the part of a split in the filtered category", () => {
    expect(total([split])).toEqual(spent(9000));
    expect(total([split], { categoryIds: ["food"] })).toEqual(spent(6000));
    expect(total([split], { categoryIds: ["food"], grouped: true })).toEqual(spent(6000));
    expect(total([split], { categoryIds: ["food", "home"] })).toEqual(spent(9000));
  });

  it("is the sum of the headings when grouped by category", () => {
    const rows = [row("a", -140), row("b", -140), row("c", -140, { categoryId: "home" })];
    expect(total(rows, { grouped: true })).toEqual(spent(400));
    expect(total(rows)).toEqual(spent(300));
  });

  it("gives no grouped total for transfers alone", () => {
    const rows = [row("move", -50000, { categoryId: "moves" })];
    expect(total(rows, { grouped: true })).toBeNull();
  });
});

describe("categoryParts", () => {
  it("gives a split row the part filed in the filtered category", () => {
    const rows = [split, row("a", -100), spend("b", "2026-12-02", 5, "food")];
    expect([...categoryParts(books(...rows), rows, ["food"])]).toEqual([
      ["s", { categoryId: "food", cents: -6000 }],
    ]);
  });

  it("leaves a split that sits wholly inside the filter as it is", () => {
    expect(categoryParts(books(split), [split], ["food", "home"]).size).toBe(0);
  });
});

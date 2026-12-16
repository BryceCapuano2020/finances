import { describe, expect, it } from "vitest";
import { breakdownView } from "../budget/hero.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { categoryActivity } from "./category-activity.ts";

const snap = withSnapshot({
  accounts: [account({ id: "a1" }), account({ id: "v", institution: "Venmo" })],
  categories: [
    category({ id: "food", name: "Food" }),
    category({ id: "pay", name: "Pay", kind: "income" }),
  ],
  transactions: [
    tx({
      id: "d",
      categoryId: "food",
      amountCents: -20000,
      date: "2030-12-04",
      merchant: "Noodle House",
    }),
    tx({
      id: "p",
      accountId: "v",
      categoryId: "food",
      amountCents: 8000,
      date: "2030-12-06",
      merchant: "Jordan Lee",
    }),
    tx({
      id: "q",
      accountId: "v",
      categoryId: "food",
      amountCents: 3000,
      date: "2030-12-07",
      merchant: "Sam Poe",
    }),
    tx({ id: "old", categoryId: "food", amountCents: -999, date: "2030-11-30" }),
    tx({ id: "inc", categoryId: "pay", amountCents: 5000, date: "2030-12-02" }),
  ],
  paybackLinks: [{ id: "l", chargeId: "d", paybackId: "p", confirmed: true }],
});

describe("categoryActivity", () => {
  it("lists charges, folded paybacks and loose credits at their own dates", () => {
    const rows = categoryActivity(snap, "food", "2030-12-01", "2030-12-31");
    expect(rows.map((t) => [t.id, t.amountCents, t.date]).sort()).toEqual([
      ["d", -20000, "2030-12-04"],
      ["p", 8000, "2030-12-06"],
      ["q", 3000, "2030-12-07"],
    ]);
  });
  it("lists uncategorized spending with its linked paybacks and sums to the header", () => {
    const s = withSnapshot({
      categories: [category({ id: "food" })],
      transactions: [
        tx({ id: "u", categoryId: null, amountCents: -9000, date: "2030-12-04" }),
        tx({ id: "up", categoryId: null, amountCents: 4500, date: "2030-12-06" }),
        tx({ id: "other", categoryId: null, amountCents: 2000, date: "2030-12-07" }),
      ],
      paybackLinks: [{ id: "l", chargeId: "u", paybackId: "up", confirmed: true }],
    });
    const rows = categoryActivity(s, "Uncategorized", "2030-12-01", "2030-12-31");
    expect(rows.map((t) => t.id).sort()).toEqual(["other", "u", "up"]);
    expect(rows.reduce((total, t) => total + t.amountCents, 0)).toBe(-2500);
  });
  it("sums to the category net", () => {
    const rows = categoryActivity(snap, "food", "2030-12-01", "2030-12-31");
    expect(rows.reduce((s, t) => s + t.amountCents, 0)).toBe(-9000);
  });
  it("keeps a week to its own dates", () => {
    const s = withSnapshot({
      categories: [category({ id: "food" })],
      transactions: [
        tx({ id: "u", categoryId: null, amountCents: -14800, date: "2030-12-08" }),
        tx({ id: "later", categoryId: null, amountCents: 3000, date: "2030-12-10" }),
      ],
    });
    const rows = categoryActivity(s, "Uncategorized", "2030-12-02", "2030-12-08");
    expect(rows.map((t) => t.id)).toEqual(["u"]);
  });
});

describe("categoryActivity splits", () => {
  const s = withSnapshot({
    categories: [category({ id: "shop" }), category({ id: "pets" })],
    transactions: [
      tx({
        id: "s",
        categoryId: "shop",
        amountCents: -6000,
        date: "2030-12-05",
        merchant: "Big Store",
        splits: [
          { categoryId: "shop", amountCents: -4000 },
          { categoryId: "pets", amountCents: -2000 },
        ],
      }),
    ],
  });
  it("lists each line in its own category with the parent's date and merchant", () => {
    const rowsOf = (id: string) =>
      categoryActivity(s, id, "2030-12-01", "2030-12-31").map((t) => [
        t.amountCents,
        t.date,
        t.merchant,
      ]);
    expect(rowsOf("shop")).toEqual([[-4000, "2030-12-05", "Big Store"]]);
    expect(rowsOf("pets")).toEqual([[-2000, "2030-12-05", "Big Store"]]);
  });
  it("matches breakdownView totals", () => {
    const slices = breakdownView(s, "2030-12-01", "2030-12-31").slices;
    for (const slice of slices) {
      const rows = categoryActivity(s, slice.categoryId ?? "", "2030-12-01", "2030-12-31");
      expect(0 - rows.reduce((total, t) => total + t.amountCents, 0)).toBe(slice.cents);
    }
  });
});

describe("categoryActivity split lines by id", () => {
  const s = withSnapshot({
    categories: [category({ id: "food" }), category({ id: "fun" })],
    transactions: [
      tx({
        id: "s",
        categoryId: "food",
        amountCents: -9000,
        date: "2030-12-10",
        splits: [
          { categoryId: "food", amountCents: -6000 },
          { categoryId: "fun", amountCents: -3000 },
        ],
      }),
      tx({ id: "d", categoryId: "food", amountCents: -2000, date: "2030-12-12" }),
    ],
  });
  const rowsOf = (id: string) => categoryActivity(s, id, "2030-12-01", "2030-12-31");
  it("lists each split line under its own category", () => {
    expect(rowsOf("food").map((t) => [t.id, t.amountCents])).toEqual([
      ["s#0", -6000],
      ["d", -2000],
    ]);
    expect(rowsOf("fun").map((t) => [t.id, t.amountCents])).toEqual([["s#1", -3000]]);
  });
  it("sums to the category figure", () => {
    expect(rowsOf("food").reduce((total, t) => total + t.amountCents, 0)).toBe(-8000);
  });
});

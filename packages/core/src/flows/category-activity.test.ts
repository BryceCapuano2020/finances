import { describe, expect, it } from "vitest";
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
  it("sums to the category net", () => {
    const rows = categoryActivity(snap, "food", "2030-12-01", "2030-12-31");
    expect(rows.reduce((s, t) => s + t.amountCents, 0)).toBe(-9000);
  });
});

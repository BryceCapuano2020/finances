import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { categoryTopMerchants } from "./category-view.ts";
import { ledger, spend } from "./fixtures.ts";

type Named = readonly (readonly [string, string])[];

const tied: Named = [
  ["b2", "Books"],
  ["z1", "Apples"],
  ["b1", "Books"],
];

const orders: [string, Named][] = [
  ["as listed", tied],
  ["reversed", [...tied].reverse()],
];

describe.each(orders)("equal top merchants stand by name, then id, %s", (_, order) => {
  it("in the month and the year", () => {
    const snapshot = ledger({
      asOf: "2030-03-20",
      categories: [category({ id: "dining" })],
      transactions: order.map(([id, name]) => ({
        ...spend(`t-${id}`, "2030-03-05", 1000),
        merchant: name,
        sourceMerchant: id,
      })),
    });
    const { month, year } = categoryTopMerchants(snapshot, "dining", "2030-03");
    expect(month.map((m) => m.id)).toEqual(["z1", "b1", "b2"]);
    expect(year.map((m) => m.id)).toEqual(["z1", "b1", "b2"]);
  });

  it("names a merchant the same way when two names share its newest day", () => {
    const snapshot = ledger({
      asOf: "2030-03-20",
      categories: [category({ id: "dining" })],
      transactions: order.map(([id, name]) => ({
        ...spend(`t-${id}`, "2030-03-05", 1000),
        merchant: name,
        sourceMerchant: "shop",
      })),
    });
    const [merchant] = categoryTopMerchants(snapshot, "dining", "2030-03").month;
    expect(merchant?.name).toBe("Apples");
  });
});

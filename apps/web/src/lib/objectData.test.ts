import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { merchantTarget, merchantTransactions } from "./objectData.ts";

const tx = (id: string, merchant: string) =>
  ({ id, merchant: asMerchant(merchant), amountCents: -100 }) as unknown as Transaction;

describe("merchant object data", () => {
  it("targets a transaction's merchant by its stored name", () => {
    expect(merchantTarget(tx("1", "Corner Market"))).toEqual({
      kind: "merchant",
      id: "Corner Market",
    });
  });

  it("lists only that merchant's transactions", () => {
    const list = [tx("1", "Corner Market"), tx("2", "Bus Line"), tx("3", "Corner Market")];
    expect(merchantTransactions(list, "Corner Market").map((t) => t.id)).toEqual(["1", "3"]);
  });
});

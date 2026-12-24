import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import type { Transaction } from "./merchant.ts";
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

  it("keeps a renamed row under its source merchant", () => {
    const renamed = { ...tx("4", "Corner"), sourceMerchant: "Corner Market" } as Transaction;
    expect(merchantTarget(renamed).id).toBe("Corner Market");
    expect(merchantTransactions([renamed, tx("1", "Corner Market")], "Corner Market")).toHaveLength(
      2,
    );
  });

  it("lists only that merchant's transactions", () => {
    const list = [tx("1", "Corner Market"), tx("2", "Bus Line"), tx("3", "Corner Market")];
    expect(merchantTransactions(list, "Corner Market").map((t) => t.id)).toEqual(["1", "3"]);
  });
});

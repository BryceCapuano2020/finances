import { describe, expect, it } from "vitest";
import { genericMerchantGroups } from "./generic-merchants.ts";
import { emptySnapshot, tx, withSnapshot } from "./testkit.ts";

describe("genericMerchantGroups", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(genericMerchantGroups(emptySnapshot())).toEqual([]);
  });

  it("groups a generic name used twice", () => {
    const transactions = [
      tx({ id: "t1", merchant: "Subscription" }),
      tx({ id: "t2", merchant: " subscription " }),
    ];
    expect(genericMerchantGroups(withSnapshot({ transactions }))).toEqual([["t1", "t2"]]);
  });

  it("ignores a single use", () => {
    const transactions = [tx({ id: "t1", merchant: "POS" })];
    expect(genericMerchantGroups(withSnapshot({ transactions }))).toEqual([]);
  });

  it("ignores named merchants", () => {
    const transactions = [
      tx({ id: "t1", merchant: "Coffee" }),
      tx({ id: "t2", merchant: "Coffee" }),
    ];
    expect(genericMerchantGroups(withSnapshot({ transactions }))).toEqual([]);
  });
});

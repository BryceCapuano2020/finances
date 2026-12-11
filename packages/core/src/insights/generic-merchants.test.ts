import { describe, expect, it } from "vitest";
import { GENERIC_MERCHANT_NAMES, genericMerchants } from "./generic-merchants.ts";
import { emptySnapshot, tx, withSnapshot } from "./testkit.ts";

describe("genericMerchants", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(genericMerchants(emptySnapshot())).toEqual([]);
  });

  it("exports the generic names", () => {
    expect(GENERIC_MERCHANT_NAMES).toEqual(
      expect.arrayContaining(["subscription", "payment", "purchase", "pos"]),
    );
  });

  it("flags a generic name used twice", () => {
    const transactions = [
      tx({ id: "t1", merchant: "Subscription" }),
      tx({ id: "t2", merchant: " subscription " }),
    ];
    const [insight] = genericMerchants(withSnapshot({ transactions }));
    expect(insight?.key).toBe("data_hygiene:generic_merchant:subscription");
    expect(insight?.severity).toBe("info");
    expect(insight?.title).toContain("2");
    expect(insight?.subjectIds).toEqual(["t1", "t2"]);
    expect(insight?.figures).toEqual([{ label: "Transactions", value: "2" }]);
  });

  it("does not flag a single use", () => {
    const transactions = [tx({ id: "t1", merchant: "POS" })];
    expect(genericMerchants(withSnapshot({ transactions }))).toEqual([]);
  });

  it("does not flag named merchants", () => {
    const transactions = [
      tx({ id: "t1", merchant: "Coffee" }),
      tx({ id: "t2", merchant: "Coffee" }),
    ];
    expect(genericMerchants(withSnapshot({ transactions }))).toEqual([]);
  });
});

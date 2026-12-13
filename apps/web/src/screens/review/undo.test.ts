import { describe, expect, it } from "vitest";
import { asMerchant } from "../../lib/merchant.ts";
import type { ReviewTransaction } from "./contract.ts";
import { inverse } from "./undo.ts";

const tx: ReviewTransaction = {
  id: "t1",
  accountId: "a",
  date: "2030-01-02",
  amountCents: -1000,
  merchant: asMerchant("Example"),
  rawDescription: "EXAMPLE",
  categoryId: "groceries",
  notes: "",
  pending: false,
  reviewed: false,
};

describe("inverse", () => {
  it("restores only the fields the patch changed", () => {
    expect(inverse(tx, { categoryId: "coffee", reviewed: true })).toEqual({
      categoryId: "groceries",
      reviewed: false,
    });
  });

  it("clears a decision that was never made", () => {
    expect(inverse(tx, { countAsSpending: false })).toEqual({ countAsSpending: undefined });
  });

  it("restores a decision that was made", () => {
    expect(inverse({ ...tx, countAsSpending: false }, { countAsSpending: true })).toEqual({
      countAsSpending: false,
    });
  });
});

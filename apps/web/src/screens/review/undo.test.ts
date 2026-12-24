import { describe, expect, it } from "vitest";
import { asMerchant } from "../../arch/asMerchant.ts";
import type { ReviewTransaction } from "./contract.ts";
import { inverse, isNoop } from "./undo.ts";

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
      categoryFromUser: false,
      reviewed: false,
    });
  });

  it("clears a decision that was never made", () => {
    expect(inverse(tx, { countAsSpending: false })).toEqual({ countAsSpending: null });
  });

  it("survives JSON with the unset state explicit", () => {
    const body = JSON.parse(
      JSON.stringify(inverse(tx, { countAsSpending: false, reviewed: true })),
    );
    expect(body).toEqual({ countAsSpending: null, reviewed: false });
  });

  it("restores whether the category came from the user", () => {
    expect(inverse(tx, { categoryId: "coffee" })).toEqual({
      categoryId: "groceries",
      categoryFromUser: false,
    });
    expect(inverse({ ...tx, categoryFromUser: true }, { categoryId: "coffee" })).toEqual({
      categoryId: "groceries",
      categoryFromUser: true,
    });
  });

  it("restores a decision that was made", () => {
    expect(inverse({ ...tx, countAsSpending: false }, { countAsSpending: true })).toEqual({
      countAsSpending: false,
    });
  });
});

describe("isNoop", () => {
  it("is true when every key already holds the patched value", () => {
    expect(isNoop({ ...tx, reviewed: true }, { reviewed: true })).toBe(true);
    expect(isNoop({ ...tx, reviewed: true }, { categoryId: "groceries", reviewed: true })).toBe(
      true,
    );
  });

  it("is false when any key differs", () => {
    expect(isNoop(tx, { reviewed: true })).toBe(false);
    expect(isNoop({ ...tx, reviewed: true }, { categoryId: "coffee", reviewed: true })).toBe(false);
    expect(isNoop({ ...tx, reviewed: true }, { countAsSpending: false, reviewed: true })).toBe(
      false,
    );
  });
});

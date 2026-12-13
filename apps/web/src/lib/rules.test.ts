import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { ruleFromTransaction } from "./rules.ts";

const tx = { merchant: "Corner Market" } as Transaction;

describe("ruleFromTransaction", () => {
  it("matches the merchant and sets the category", () => {
    expect(ruleFromTransaction(tx, "groceries")).toEqual({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "groceries" },
    });
  });
});

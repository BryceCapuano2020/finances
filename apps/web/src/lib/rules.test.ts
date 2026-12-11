import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { ruleFromTransaction, summarizeRule } from "./rules.ts";

const tx = { merchant: "Corner Market" } as Transaction;

describe("ruleFromTransaction", () => {
  it("matches the merchant and sets the category", () => {
    expect(ruleFromTransaction(tx, "groceries")).toEqual({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "groceries" },
    });
  });
});

describe("summarizeRule", () => {
  it("reads criteria in plain words", () => {
    expect(
      summarizeRule({
        id: "r",
        criteria: { merchant: { op: "eq", value: "Corner Market" } },
        actions: {},
      }),
    ).toBe("Merchant is Corner Market");
    expect(
      summarizeRule({
        id: "r",
        criteria: { merchant: { op: "contains", value: "cafe" } },
        actions: {},
      }),
    ).toBe("Merchant contains cafe");
    expect(summarizeRule({ id: "r", criteria: { statementContains: "ACH" }, actions: {} })).toBe(
      "Statement contains ACH",
    );
    expect(summarizeRule({ id: "r", criteria: {}, actions: {} })).toBe("Any transaction");
  });
});

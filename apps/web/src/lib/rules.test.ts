import type { Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { ruleExists, ruleFromTransaction } from "./rules.ts";

const tx = { merchant: asMerchant("Corner Market") } as Transaction;
const venmo = {
  merchant: asMerchant("Venmo"),
  rawDescription: "VENMO PAYMENT RILEY CHEN",
} as Transaction;

describe("ruleFromTransaction", () => {
  it("matches the merchant and sets the category", () => {
    expect(ruleFromTransaction(tx, "groceries")).toEqual({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "groceries" },
    });
  });

  it("keys a Venmo payment on the person, not on Venmo", () => {
    expect(ruleFromTransaction(venmo, "dining")).toEqual({
      criteria: { statementContains: "Riley Chen" },
      actions: { setCategoryId: "dining" },
    });
  });
});

describe("ruleExists", () => {
  const rule = (criteria: Rule["criteria"], setCategoryId: string): Rule => ({
    id: "r",
    criteria,
    actions: { setCategoryId },
  });
  const cafe = {
    merchant: asMerchant("Corner Cafe"),
    rawDescription: "CORNER CAFE",
    accountId: "a",
    amountCents: -400,
  } as Transaction;

  it("sees a contains rule that already sets the category", () => {
    const rules = [rule({ merchant: { op: "contains", value: "Cafe" } }, "coffee")];
    expect(ruleExists(rules, cafe, "coffee")).toBe(true);
    expect(ruleExists(rules, cafe, "dining")).toBe(false);
  });
});

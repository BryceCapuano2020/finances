import type { Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../../arch/asMerchant.ts";
import type { Transaction } from "../../lib/merchant.ts";
import { coveringRule } from "./covered.ts";

const tx = {
  id: "t",
  accountId: "a",
  date: "2030-01-02",
  amountCents: -500,
  merchant: asMerchant("Bluebird Coffee"),
  rawDescription: "BLUEBIRD COFFEE",
  notes: "",
  pending: false,
  reviewed: false,
} as Transaction;

const rule = (value: string, setCategoryId: string): Rule => ({
  id: value,
  criteria: { merchant: { op: "contains", value } },
  actions: { setCategoryId },
});

describe("coveringRule", () => {
  it("finds a broader rule that already sets the category", () => {
    expect(coveringRule([rule("Coffee", "coffee")], tx, "coffee")?.id).toBe("Coffee");
  });

  it("ignores a rule that sets another category or does not match", () => {
    expect(coveringRule([rule("Coffee", "food"), rule("Hardware", "coffee")], tx, "coffee")).toBe(
      undefined,
    );
  });
});

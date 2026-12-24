import type { Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import type { Transaction } from "./merchant.ts";
import { applyStates, ruleChanges, ruleExists, ruleFromTransaction } from "./rules.ts";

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

  it("keys a renamed row on its source merchant", () => {
    const renamed = {
      merchant: asMerchant("Corner"),
      sourceMerchant: "Corner Market",
    } as Transaction;
    expect(ruleFromTransaction(renamed, "groceries")?.criteria).toEqual({
      merchant: { op: "eq", value: "Corner Market" },
    });
  });

  it("keys a Venmo charge on the person and only matches money out", () => {
    expect(ruleFromTransaction({ ...venmo, amountCents: -2500 }, "dining")).toEqual({
      criteria: { statementContains: "Riley Chen", amount: { op: "gt", cents: 0 } },
      actions: { setCategoryId: "dining" },
    });
  });
});

describe("a received peer row", () => {
  it("offers no rule", () => {
    expect(ruleFromTransaction({ ...venmo, amountCents: 5000 }, "dining")).toBeNull();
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

describe("ruleChanges", () => {
  const snapshot = {
    categories: [{ id: "groc", name: "Groceries", group: "Food", disabled: false }],
    rules: [],
    transactions: [
      {
        id: "t1",
        merchant: asMerchant("Corner Market"),
        categoryId: null,
        amountCents: -500,
        accountId: "a1",
        rawDescription: "",
      },
      {
        id: "t2",
        merchant: asMerchant("Other"),
        categoryId: null,
        amountCents: -500,
        accountId: "a1",
        rawDescription: "",
      },
    ],
  } as unknown as Parameters<typeof ruleChanges>[0];
  const rule = {
    id: "r1",
    criteria: { merchant: { op: "eq" as const, value: "Corner Market" } },
    actions: { setCategoryId: "groc" },
  };

  it("lists the transactions a rule changes with their old and new state", () => {
    const { before, after } = ruleChanges(snapshot, [rule], rule);
    expect(before.map((t) => [t.id, t.categoryId])).toEqual([["t1", null]]);
    expect(after.map((t) => [t.id, t.categoryId])).toEqual([["t1", "groc"]]);
  });

  it("leaves rows the user categorized and rows of other rules alone", () => {
    const other = {
      ...rule,
      id: "r2",
      criteria: { merchant: { op: "eq" as const, value: "Other" } },
    };
    const manual = {
      ...snapshot,
      transactions: snapshot.transactions.map((t) =>
        t.id === "t1" ? { ...t, categoryFromUser: true } : t,
      ),
    };
    expect(ruleChanges(manual, [rule, other], rule).after).toEqual([]);
    expect(ruleChanges(snapshot, [rule, other], other).after.map((t) => t.id)).toEqual(["t2"]);
  });

  it("applies and restores states", () => {
    const { before, after } = ruleChanges(snapshot, [rule], rule);
    const applied = applyStates(snapshot, after);
    expect(applied.transactions.map((t) => t.categoryId)).toEqual(["groc", null]);
    const restored = applyStates(applied, before);
    expect(restored.transactions.map((t) => t.categoryId)).toEqual([null, null]);
  });
});

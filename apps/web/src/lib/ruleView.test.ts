import type { Account, Category, Rule, Tag } from "@finances/core";
import { describe, expect, it } from "vitest";
import { thenParts, whenParts } from "./ruleView.ts";

const accounts = [{ id: "a1", name: "Everyday Checking" }] as Account[];
const categories = [{ id: "coffee", name: "Coffee", group: "Food", disabled: false }] as Category[];
const tags: Tag[] = [{ id: "trip", name: "trip" }];
const rule = (criteria: Rule["criteria"], actions: Rule["actions"] = {}): Rule => ({
  id: "r",
  criteria,
  actions,
});

describe("whenParts", () => {
  it("reads a merchant condition as an operator and a name", () => {
    expect(whenParts(rule({ merchant: { op: "eq", value: "Corner Cafe" } }), accounts)).toEqual([
      { label: "Merchant is", value: "Corner Cafe" },
    ]);
    expect(
      whenParts(rule({ merchant: { op: "contains", value: "cafe" } }), accounts)[0]?.label,
    ).toBe("Merchant contains");
  });

  it("shows the cleaned merchant name", () => {
    const parts = whenParts(rule({ merchant: { op: "eq", value: "SQ *CORNER CAFE" } }), accounts);
    expect(parts[0]?.value).toBe("Corner Cafe");
  });

  it("reads amount, account and statement conditions", () => {
    const parts = whenParts(
      rule({
        amount: { op: "between", cents: 1000, toCents: 2550 },
        accountIds: ["a1"],
        statementContains: "ACH",
      }),
      accounts,
    );
    expect(parts).toEqual([
      { label: "Statement contains", value: "ACH" },
      { label: "Amount between", value: "$10 to $25.50" },
      { label: "Account is", value: "Everyday Checking" },
    ]);
  });

  it("names a rule with no condition", () => {
    expect(whenParts(rule({}), accounts)).toEqual([{ label: "Any transaction", value: "" }]);
  });
});

describe("thenParts", () => {
  it("lists category, rename, payback, tags and hide in order", () => {
    const parts = thenParts(
      rule(
        {},
        {
          setCategoryId: "coffee",
          setMerchant: "Cafe",
          paybackCategoryId: "coffee",
          addTags: ["trip", "gone"],
          hide: true,
        },
      ),
      categories,
      tags,
    );
    expect(parts).toEqual([
      { kind: "category", label: "Coffee", categoryId: "coffee" },
      { kind: "text", label: "Rename to", value: "Cafe" },
      { kind: "category", label: "Payback for Coffee", categoryId: "coffee" },
      { kind: "text", label: "Tag", value: "trip" },
      { kind: "text", label: "Hide", value: "" },
    ]);
  });
});

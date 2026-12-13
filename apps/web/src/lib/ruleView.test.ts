import type { Account, Category, Rule, Tag } from "@finances/core";
import { describe, expect, it } from "vitest";
import { thenView, whenView } from "./ruleView.ts";

const accounts = [
  { id: "a1", name: "Everyday Checking", institution: "Bank", type: "cash" },
] as Account[];
const categories = [{ id: "coffee", name: "Coffee", group: "Food", disabled: false }] as Category[];
const tags: Tag[] = [{ id: "trip", name: "trip" }];
const rule = (criteria: Rule["criteria"], actions: Rule["actions"] = {}): Rule => ({
  id: "r",
  criteria,
  actions,
});

describe("whenView", () => {
  it("shows a merchant name alone when the match is is", () => {
    expect(whenView(rule({ merchant: { op: "eq", value: "Corner Cafe" } }), accounts)).toEqual({
      lead: "",
      main: "Corner Cafe",
      extras: [],
    });
  });

  it("shows the match word only when it is contains", () => {
    expect(whenView(rule({ merchant: { op: "contains", value: "cafe" } }), accounts)).toMatchObject(
      {
        lead: "contains",
        main: "Cafe",
      },
    );
  });

  it("shows the cleaned merchant name", () => {
    const view = whenView(rule({ merchant: { op: "eq", value: "SQ *CORNER CAFE" } }), accounts);
    expect(view.main).toBe("Corner Cafe");
  });

  it("lists other conditions as extras", () => {
    const view = whenView(
      rule({
        merchant: { op: "eq", value: "Jordan Lee" },
        amount: { op: "between", cents: 1000, toCents: 2550 },
        accountIds: ["a1"],
        statementContains: "ACH",
      }),
      accounts,
    );
    expect(view.extras).toEqual(["statement ACH", "$10 to $25.50", "Everyday Checking"]);
  });

  it("promotes the first extra when there is no merchant", () => {
    expect(whenView(rule({ amount: { op: "gt", cents: 5000 } }), accounts)).toEqual({
      lead: "",
      main: "over $50",
      extras: [],
    });
  });

  it("names a rule with no condition", () => {
    expect(whenView(rule({}), accounts).main).toBe("Any transaction");
  });
});

describe("thenView", () => {
  it("puts the category in a chip and the rest in muted notes", () => {
    const view = thenView(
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
    expect(view).toEqual({
      category: { id: "coffee", name: "Coffee" },
      notes: ["Payback, Coffee", "Rename to Cafe", "Tag trip", "Hidden"],
    });
  });

  it("has no category chip when the rule sets none", () => {
    expect(thenView(rule({}, { hide: true }), categories, tags).category).toBeNull();
  });
});

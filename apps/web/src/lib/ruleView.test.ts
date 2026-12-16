import type { Account, Category, Rule, Tag } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dropIndex, groupRules, numberRules, restoreBody, thenView, whenView } from "./ruleView.ts";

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
      notes: ["Payback for Coffee", "Rename to Cafe", "Tag trip", "Hide from spending"],
      none: false,
    });
  });

  it("has no category chip when the rule sets none", () => {
    expect(thenView(rule({}, { hide: true }), categories, tags).category).toBeNull();
  });
});

describe("a rule with only an action this version does not know", () => {
  const retired = rule({}, { retiredAction: "x1" } as Rule["actions"]);

  it("shows no actions", () => {
    const view = thenView(retired, categories, tags);
    expect(view).toEqual({ category: null, notes: [], none: true });
    expect(thenView(rule({}, { hide: true }), categories, tags).none).toBe(false);
  });

  it("sends only known actions when a deleted rule is restored", () => {
    const body = restoreBody({ ...retired, actions: { ...retired.actions, hide: true } });
    expect(body.actions).toEqual({ hide: true });
  });
});

describe("dropIndex", () => {
  it("lands a rule above the row under the drop line, moving down", () => {
    expect(dropIndex(0, 2, "before")).toBe(1);
  });

  it("lands a rule above the row under the drop line, moving up", () => {
    expect(dropIndex(3, 1, "before")).toBe(1);
  });

  it("lands a rule below the row under the drop line, moving down", () => {
    expect(dropIndex(0, 2, "after")).toBe(2);
  });

  it("lands a rule below the row under the drop line, moving up", () => {
    expect(dropIndex(3, 1, "after")).toBe(2);
  });

  it("moves a rule one row down when dropped below the next row", () => {
    expect(dropIndex(0, 1, "after")).toBe(1);
  });

  it("can drop a rule last", () => {
    expect(dropIndex(0, 4, "after")).toBe(4);
  });
});

describe("numberRules", () => {
  const rules = ["a", "b", "c", "d"].map((id) => ({ id, criteria: {}, actions: {} }));
  const stats = new Map(
    rules.map((r) => [
      r.id,
      {
        id: r.id,
        matchIds: [],
        unused: r.id === "a" || r.id === "c",
        blockedBy: null,
        duplicateOf: null,
      },
    ]),
  );

  it("splits used and unused rules", () => {
    const { main, unused } = groupRules(rules, stats);
    expect(main.map((r) => r.id)).toEqual(["b", "d"]);
    expect(unused.map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("numbers every rule by its place in the evaluation order", () => {
    const numbers = numberRules(rules);
    expect([...numbers.entries()]).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ]);
  });
});

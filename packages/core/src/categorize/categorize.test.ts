import { describe, expect, it } from "vitest";
import { category, emptySnapshot, rule, tx, withSnapshot } from "../insights/testkit.ts";
import { categorize } from "./index.ts";

const categories = [
  category({ id: "groc", name: "Groceries" }),
  category({ id: "dine", name: "Restaurants" }),
  category({ id: "misc", name: "Shopping" }),
];

describe("categorize", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(categorize(emptySnapshot())).toEqual([]);
  });

  it("applies the first matching rule", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", merchant: "Corner Market" })],
      rules: [
        rule({
          id: "r1",
          criteria: { merchant: { op: "contains", value: "market" } },
          actions: { setCategoryId: "groc", setMerchant: "Corner Market Inc" },
        }),
        rule({
          id: "r2",
          criteria: { merchant: { op: "contains", value: "market" } },
          actions: { setCategoryId: "dine" },
        }),
      ],
    });
    const [changed] = categorize(snapshot);
    expect(changed?.categoryId).toBe("groc");
    expect(changed?.merchant).toBe("Corner Market Inc");
  });

  it("returns only transactions that change", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", merchant: "Corner Market", categoryId: "groc" }),
        tx({ id: "t2", merchant: "Other" }),
      ],
      rules: [
        rule({
          id: "r1",
          criteria: { merchant: { op: "contains", value: "market" } },
          actions: { setCategoryId: "groc" },
        }),
      ],
    });
    expect(categorize(snapshot)).toEqual([]);
  });

  it("recategorizes a transaction that already has a category when a rule matches", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", merchant: "Market", categoryId: "misc" })],
      rules: [
        rule({
          id: "r1",
          criteria: { merchant: { op: "eq", value: "market" } },
          actions: { setCategoryId: "groc" },
        }),
      ],
    });
    expect(categorize(snapshot)[0]?.categoryId).toBe("groc");
  });

  it("maps the Plaid detailed category when no rule matches", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", providerCategory: "FOOD_AND_DRINK_GROCERIES" })],
    });
    expect(categorize(snapshot)[0]?.categoryId).toBe("groc");
  });

  it("falls back to the primary category", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", providerCategory: "GENERAL_MERCHANDISE_SPORTING_GOODS" })],
    });
    expect(categorize(snapshot)[0]?.categoryId).toBe("misc");
  });

  it("looks up our category by name ignoring case", () => {
    const snapshot = withSnapshot({
      categories: [category({ id: "g", name: "GROCERIES" })],
      transactions: [tx({ id: "t1", providerCategory: "FOOD_AND_DRINK_GROCERIES" })],
    });
    expect(categorize(snapshot)[0]?.categoryId).toBe("g");
  });

  it("leaves unknown codes and missing categories alone", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", providerCategory: "SOMETHING_NEW" }),
        tx({ id: "t2", providerCategory: "RENT_AND_UTILITIES_RENT" }),
      ],
    });
    expect(categorize(snapshot)).toEqual([]);
  });

  it("does not map transactions that already have a category", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", categoryId: "misc", providerCategory: "FOOD_AND_DRINK_GROCERIES" }),
      ],
    });
    expect(categorize(snapshot)).toEqual([]);
  });

  it("lets a rule without a category fall through to the provider mapping", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", merchant: "Market", providerCategory: "FOOD_AND_DRINK_GROCERIES" }),
      ],
      rules: [rule({ id: "r1", criteria: {}, actions: { addTags: ["x"] } })],
    });
    expect(categorize(snapshot)[0]?.categoryId).toBe("groc");
  });

  it("applies a merchant-only rule and still lets a later rule set the category", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", merchant: "mkt 12" })],
      rules: [
        rule({
          id: "r1",
          criteria: { merchant: { op: "contains", value: "mkt" } },
          actions: { setMerchant: "Corner Market" },
        }),
        rule({
          id: "r2",
          criteria: { merchant: { op: "contains", value: "mkt" } },
          actions: { setCategoryId: "groc" },
        }),
      ],
    });
    const [changed] = categorize(snapshot);
    expect(changed?.merchant).toBe("Corner Market");
    expect(changed?.categoryId).toBe("groc");
  });

  it("never touches a transaction the user categorized", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", merchant: "Market", categoryId: "misc", categoryFromUser: true }),
        tx({
          id: "t2",
          merchant: "Other",
          categoryFromUser: true,
          providerCategory: "FOOD_AND_DRINK_GROCERIES",
        }),
      ],
      rules: [
        rule({
          id: "r1",
          criteria: {},
          actions: { setCategoryId: "groc", setMerchant: "Renamed" },
        }),
      ],
    });
    expect(categorize(snapshot)).toEqual([]);
  });

  it("skips rules whose category does not exist", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [tx({ id: "t1", merchant: "Market" })],
      rules: [
        rule({
          id: "r1",
          criteria: { merchant: { op: "eq", value: "market" } },
          actions: { setCategoryId: "ghost", setMerchant: "Ghost" },
        }),
        rule({
          id: "r2",
          criteria: { merchant: { op: "eq", value: "market" } },
          actions: { setCategoryId: "groc" },
        }),
      ],
    });
    const [changed] = categorize(snapshot);
    expect(changed?.categoryId).toBe("groc");
    expect(changed?.merchant).toBe("Market");
  });
});

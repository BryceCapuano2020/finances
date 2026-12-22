import { describe, expect, it } from "vitest";
import { category, emptySnapshot, rule, tx, withSnapshot } from "../insights/testkit.ts";
import { applyRule, categorize } from "./index.ts";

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

  describe("new actions", () => {
    const run = (actions: object, over = {}, criteria = {}) =>
      categorize(
        withSnapshot({
          categories,
          transactions: [tx({ id: "t1", merchant: "Corner Market", ...over })],
          rules: [rule({ id: "r1", criteria, actions })],
        }),
      )[0];

    it("adds tags from every matching rule once", () => {
      const out = categorize(
        withSnapshot({
          categories,
          transactions: [tx({ id: "t1", tagIds: ["a"] })],
          rules: [
            rule({ id: "r1", actions: { addTags: ["a", "b"] } }),
            rule({ id: "r2", actions: { addTags: ["b", "c"] } }),
          ],
        }),
      );
      expect(out[0]?.tagIds).toEqual(["a", "b", "c"]);
    });

    it("leaves a transaction alone when it already has every tag", () => {
      expect(run({ addTags: ["a"] }, { tagIds: ["a"] })).toBeUndefined();
    });

    it("hides a matching transaction from spending", () => {
      expect(run({ hide: true })?.countAsSpending).toBe(false);
    });

    it("leaves a transaction alone when it is already hidden", () => {
      expect(run({ hide: true }, { countAsSpending: false })).toBeUndefined();
    });

    it("keeps a spending choice the owner already made", () => {
      expect(run({ hide: true }, { countAsSpending: true })).toBeUndefined();
    });

    it("files a matching credit under the payback category", () => {
      expect(run({ paybackCategoryId: "dine" }, { amountCents: 4000 })?.categoryId).toBe("dine");
    });

    it("ignores the payback action on a charge", () => {
      expect(run({ paybackCategoryId: "dine" }, { amountCents: -4000 })).toBeUndefined();
    });

    it("lets a set category win over a payback category", () => {
      const out = run({ setCategoryId: "groc", paybackCategoryId: "dine" }, { amountCents: 4000 });
      expect(out?.categoryId).toBe("groc");
    });

    it("skips a payback rule whose category is gone", () => {
      expect(run({ paybackCategoryId: "gone" }, { amountCents: 4000 })).toBeUndefined();
    });
  });
});

describe("applyRule", () => {
  const cafe = rule({
    id: "r1",
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "dine" },
  });
  const other = rule({
    id: "r2",
    criteria: { merchant: { op: "eq", value: "Other Shop" } },
    actions: { setCategoryId: "misc" },
  });

  it("changes only rows the given rule matches", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", merchant: "Corner Cafe", categoryId: "groc" }),
        tx({ id: "t2", merchant: "Other Shop", categoryId: "groc" }),
        tx({ id: "t3", merchant: "Market", providerCategory: "FOOD_AND_DRINK_GROCERIES" }),
      ],
      rules: [cafe, other],
    });
    expect(applyRule(snapshot, cafe).map((t) => t.id)).toEqual(["t1"]);
  });

  it("leaves a row the user categorized alone", () => {
    const snapshot = withSnapshot({
      categories,
      transactions: [
        tx({ id: "t1", merchant: "Corner Cafe", categoryId: "misc", categoryFromUser: true }),
      ],
      rules: [cafe],
    });
    expect(applyRule(snapshot, cafe)).toEqual([]);
  });
});

describe("bank defaults after a rename", () => {
  const wages = tx({ id: "w", amountCents: 300000, providerCategory: "INCOME_WAGES" });
  const filedUnder = (...all: ReturnType<typeof category>[]) =>
    categorize(withSnapshot({ categories: all, transactions: [wages] }))[0]?.categoryId;

  it("still files a paycheck under a renamed Paychecks", () => {
    expect(filedUnder(category({ id: "pay", name: "Salary", defaultName: "Paychecks" }))).toBe(
      "pay",
    );
  });

  it.each([
    ["FOOD_AND_DRINK_RESTAURANT", "Restaurants & Bars"],
    ["PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS", "Fitness"],
  ])("files %s under Monarch's %s, renamed or not", (providerCategory, monarch) => {
    const charge = tx({ id: "c", providerCategory });
    const filed = (over: { name: string; defaultName?: string }) =>
      categorize(
        withSnapshot({ categories: [category({ id: "m", ...over })], transactions: [charge] }),
      )[0]?.categoryId;
    expect(filed({ name: monarch })).toBe("m");
    expect(filed({ name: "Mine", defaultName: monarch })).toBe("m");
  });

  it("prefers the app's own name over Monarch's when both exist", () => {
    const meal = tx({ id: "c", providerCategory: "FOOD_AND_DRINK_RESTAURANT" });
    const both = [
      category({ id: "monarch", name: "Restaurants & Bars" }),
      category({ id: "own", name: "Restaurants" }),
    ];
    const [changed] = categorize(withSnapshot({ categories: both, transactions: [meal] }));
    expect(changed?.categoryId).toBe("own");
  });

  it("prefers the renamed default over a newer category with its old name", () => {
    const renamed = category({ id: "pay", name: "Salary", defaultName: "Paychecks" });
    expect(filedUnder(category({ id: "new", name: "Paychecks" }), renamed)).toBe("pay");
  });

  it("falls back to the name when the renamed default is turned off", () => {
    const off = category({ id: "pay", name: "Salary", defaultName: "Paychecks", disabled: true });
    expect(filedUnder(off, category({ id: "new", name: "Paychecks" }))).toBe("new");
  });
});

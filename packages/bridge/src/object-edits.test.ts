import { beforeEach, describe, expect, test } from "vitest";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const held = () => json(session.text());
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const categories = [category("c1", { name: "Groceries" }), category("c2", { name: "Dining" })];
const open = (more: object = {}) => {
  session.close();
  session.open(JSON.stringify(household({ categories, ...more })), TODAY);
};

beforeEach(() => open());

describe("renameMerchant", () => {
  test("renames every row of the merchant, older ones from the server too, and undoes them", () => {
    open({
      transactions: [
        row("t1"),
        row("t2", { merchant: "Corner", sourceMerchant: "Market" }),
        row("t3", { merchant: "Other Place" }),
      ],
    });
    const made = edit("renameMerchant", {
      merchant: "Market",
      to: "Grocer",
      pages: [
        JSON.stringify([
          row("old", { date: "2028-02-02" }),
          row("t1"),
          row("x", { merchant: "Market Hall" }),
        ]),
      ],
    });
    expect(sent(made)).toEqual([
      ["PATCH", "api/transactions", { ids: ["t1", "t2", "old"], set: { merchant: "Grocer" } }],
    ]);
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    expect(held().transactions.map((t: { merchant: string }) => t.merchant)).toEqual([
      "Grocer",
      "Grocer",
      "Other Place",
    ]);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    session.confirm(back.token, []);
    expect(held().transactions.map((t: { merchant: string }) => t.merchant)).toEqual([
      "Market",
      "Corner",
      "Other Place",
    ]);
  });

  test("refuses a blank name and a merchant with no rows", () => {
    expect(edit("renameMerchant", { merchant: "Market", to: "  " }).error).toBeDefined();
    expect(edit("renameMerchant", { merchant: "Nobody", to: "A" }).error).toBeDefined();
  });
});

describe("alwaysCategorize", () => {
  test("saves web's rule and deletes it on undo", () => {
    const made = edit("alwaysCategorize", { id: "t1" });
    expect(sent(made)[0]?.slice(0, 2)).toEqual(["POST", "api/rules"]);
    expect(sent(made)[0]?.[2]).toMatchObject({ actions: { setCategoryId: "c1" } });
    session.confirm(made.token, ['{"id":"r9"}']);
    expect(held().rules.map((r: { id: string }) => r.id)).toEqual(["r9"]);
    expect(sent(edit("undo", { token: made.token }))).toEqual([["DELETE", "api/rules/r9", null]]);
  });
});

describe("category edits", () => {
  test("saves the settled draft and puts the old one back", () => {
    const made = edit("categorySave", {
      draft: { ...categories[0], name: " Food ", disabled: true },
    });
    expect(sent(made)[0]?.slice(0, 2)).toEqual(["PATCH", "api/categories/c1"]);
    expect(sent(made)[0]?.[2]).toMatchObject({ name: "Food", disabled: true });
    expect(sent(made)[0]?.[2]).not.toHaveProperty("id");
    session.confirm(made.token, []);
    expect(held().categories.find((c: { id: string }) => c.id === "c1").name).toBe("Food");
    const back = edit("undo", { token: made.token });
    expect(sent(back)[0]?.[2]).toMatchObject({ name: "Groceries", disabled: false });
  });

  test("refuses a name already taken in the group", () => {
    expect(
      edit("categorySave", { draft: { ...categories[0], name: "dining" } }).error,
    ).toBeDefined();
  });

  test("merges into another category and can be taken back before it is sent", () => {
    const made = edit("categoryMerge", { id: "c1", intoId: "c2", verb: "Deleted" });
    expect(made.label).toBe("Deleted Groceries");
    expect(sent(made)).toEqual([["POST", "api/categories/c1/merge", { intoId: "c2" }]]);
    session.revert(made.token);
    expect(held().categories).toHaveLength(2);
    const again = edit("categoryMerge", { id: "c1", intoId: "c2" });
    expect(again.label).toBe("Merged Groceries into Dining");
    session.confirm(again.token, []);
    expect(held().categories.map((c: { id: string }) => c.id)).toEqual(["c2"]);
    expect(held().transactions.every((t: { categoryId: string }) => t.categoryId === "c2")).toBe(
      true,
    );
  });

  test("never merges a category into itself or a missing one", () => {
    expect(edit("categoryMerge", { id: "c1", intoId: "c1" }).error).toBeDefined();
    expect(edit("categoryMerge", { id: "c1", intoId: "gone" }).error).toBeDefined();
  });

  test("saves a month's plan and puts it back", () => {
    open({ budget: [] });
    const made = edit("categoryPlan", { id: "c1", month: "2030-01", cents: 5000 });
    expect(sent(made)).toEqual([["PUT", "api/budget/2030-01/c1", { plannedCents: 5000 }]]);
    session.confirm(made.token, []);
    const line = () =>
      held().budget.find(
        (l: { categoryId: string; month: string }) =>
          l.categoryId === "c1" && l.month === "2030-01",
      );
    expect(line()?.plannedCents).toBe(5000);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["DELETE", "api/budget/2030-01/c1", null]]);
    session.confirm(back.token, []);
    expect(line()).toBeUndefined();
  });
});

describe("categoryPlan with nothing changed", () => {
  test("sends nothing when the typed amount is the shown plan", () => {
    open({ budget: [] });
    const made = edit("categoryPlan", { id: "c1", month: "2030-01", cents: 0 });
    expect(sent(made)).toEqual([]);
    expect(made.label).toBeNull();
    expect(held().budget).toEqual([]);
  });
});

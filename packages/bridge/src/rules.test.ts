import type { Rule } from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const held = () => json(session.text());
const list = () => json(session.view("ruleList", "{}"));
const order = () => [...list().rows, ...list().unused].map((r: { id: string }) => r.id);
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);

const named = (id: string, value: string, categoryId = "c2"): Rule => ({
  id,
  criteria: { merchant: { op: "eq", value } },
  actions: { setCategoryId: categoryId },
});
const draft = (merchant: string, categoryId = "c2") => ({
  merchantOp: "eq",
  merchant,
  amountOp: "any",
  from: "",
  to: "",
  accountIds: [],
  categoryId,
  rename: "",
  paybackCategoryId: "",
  tagIds: [],
  hide: false,
  statement: "",
});
const body = (value: string, categoryId = "c2") => {
  const { id: _, ...rest } = named("", value, categoryId);
  return rest;
};

beforeEach(() => {
  session.close();
  const snapshot = household({
    categories: [category("c1"), category("c2", { name: "Dining" })],
    rules: [named("r1", "Market"), named("r2", "Nowhere"), named("r3", "Elsewhere")],
  });
  session.open(JSON.stringify(snapshot), TODAY);
});

describe("ruleSave", () => {
  test("puts a new rule first, sends what web sends and renames it", () => {
    const made = edit("ruleSave", { id: null, draft: draft("Cafe") });
    expect(sent(made)).toEqual([
      ["POST", "api/rules", body("Cafe")],
      ["PUT", "api/rules/order", { ids: ["{reply:0}", "r1", "r2", "r3"] }],
    ]);
    expect(order()).toContain(made.id);
    session.confirm(made.token, ['{"id":"r9"}', "[]"]);
    expect(held().rules.map((r: { id: string }) => r.id)).toEqual(["r9", "r1", "r2", "r3"]);
  });

  test("edits a rule in place", () => {
    const made = edit("ruleSave", { id: "r2", draft: draft("Cafe") });
    expect(sent(made)).toEqual([["PATCH", "api/rules/r2", body("Cafe")]]);
    expect(made.id).toBe("r2");
    expect(held().rules).toHaveLength(3);
  });

  test("refuses a draft with no condition", () => {
    expect(edit("ruleSave", { id: null, draft: draft("") })).toEqual({
      error: "Add a condition and an action",
    });
  });
});

describe("ruleApply", () => {
  test("changes matching rows at once and undoes the new rule with them", () => {
    const saved = edit("ruleSave", { id: null, draft: draft("Market") });
    session.confirm(saved.token, ['{"id":"r9"}', "[]"]);
    const made = edit("ruleApply", { id: "r9", previous: null });
    expect(sent(made)).toEqual([["POST", "api/rules/apply", { today: TODAY, ruleId: "r9" }]]);
    expect(made.label).toMatch(/^Rule saved, \d+ updated$/);
    const before = [{ id: "t1", categoryId: "c1", merchant: "Market" }];
    session.confirm(made.token, [
      JSON.stringify({ before, after: [{ id: "t1", categoryId: "c2", merchant: "Market" }] }),
    ]);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([
      ["DELETE", "api/rules/r9", null],
      ["POST", "api/rules/restore", { rows: before }],
    ]);
    expect(order()).not.toContain("r9");
    expect(held().transactions[0].categoryId).toBe("c2");
    session.confirm(back.token, []);
    expect(held().transactions[0].categoryId).toBe("c1");
  });

  test("counts a charge once when its pending copy was replaced by the posted row", () => {
    session.close();
    const snapshot = household({
      categories: [category("c1"), category("c2")],
      transactions: [row("t1", { pending: true }), row("t2", { date: "2030-01-11" })],
      rules: [named("r1", "Market")],
    });
    session.open(JSON.stringify(snapshot), TODAY);
    expect(edit("ruleApply", { id: "r1", previous: null }).label).toBe("Rule saved, 1 updated");
  });

  test("puts an edited rule back on undo", () => {
    const previous = JSON.stringify(body("Nowhere"));
    edit("ruleSave", { id: "r2", draft: draft("Cafe") });
    const made = edit("ruleApply", { id: "r2", previous });
    expect(made.label).toBe("Rule saved");
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PATCH", "api/rules/r2", body("Nowhere")]]);
  });
});

describe("ruleDelete and ruleCleanUp", () => {
  test("deletes and puts the rule back in its place", () => {
    const made = edit("ruleDelete", { id: "r2" });
    expect(made.label).toBe("Rule deleted");
    expect(sent(made)).toEqual([["DELETE", "api/rules/r2", null]]);
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([
      ["POST", "api/rules", body("Nowhere")],
      ["PUT", "api/rules/order", { ids: ["r1", "{reply:0}", "r3"] }],
    ]);
    session.confirm(back.token, ['{"id":"r8"}', "[]"]);
    expect(held().rules.map((r: { id: string }) => r.id)).toEqual(["r1", "r8", "r3"]);
  });

  test("removes the unused rules together", () => {
    const made = edit("ruleCleanUp", {});
    expect(made.label).toBe("Removed 2 unused rules");
    expect(sent(made)).toEqual([
      ["DELETE", "api/rules/r2", null],
      ["DELETE", "api/rules/r3", null],
    ]);
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back).at(-1)).toEqual([
      "PUT",
      "api/rules/order",
      { ids: ["r1", "{reply:0}", "{reply:1}"] },
    ]);
  });
});

describe("ruleMove", () => {
  test("moves a rule, sends the order and moves it back", () => {
    const made = edit("ruleMove", { id: "r3", to: 1 });
    expect(made.label).toBe("Moved to 2");
    expect(sent(made)).toEqual([["PUT", "api/rules/order", { ids: ["r1", "r3", "r2"] }]]);
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PUT", "api/rules/order", { ids: ["r1", "r2", "r3"] }]]);
  });
});

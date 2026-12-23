import { beforeEach, describe, expect, test } from "vitest";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const held = () => json(session.text());
const shown = () =>
  json(session.view("categories", "{}")).groups.flatMap(
    (g: { rows: { id: string; name: string; count: string; hidden: boolean }[] }) => g.rows,
  );
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);

const categories = [
  category("c1"),
  category("c2", { name: "Dining" }),
  category("c3", { name: "Paychecks", group: "Income", kind: "income", variability: null }),
];
const draft = {
  name: "Market runs",
  group: "food",
  kind: "expense",
  variability: "fixed",
  rollover: true,
  hidden: false,
};

beforeEach(() => {
  session.close();
  session.open(
    JSON.stringify(
      household({
        categories,
        transactions: [row("t1"), row("t2", { categoryId: "c2" })],
        rules: [{ id: "r1", criteria: {}, actions: { setCategoryId: "c1" } }],
      }),
    ),
    TODAY,
  );
});

describe("saveCategory", () => {
  test("sends the whole category as web does, keeps its icon on a rename and takes it back", () => {
    const made = edit("saveCategory", { id: "c1", ...draft });
    const [first] = categories;
    const { id: _, ...before } = first ?? category("c1");
    expect(sent(made)).toEqual([
      [
        "PATCH",
        "api/categories/c1",
        {
          ...before,
          name: "Market runs",
          group: "Food",
          variability: "fixed",
          rollover: true,
          emoji: "cart",
        },
      ],
    ]);
    expect(made.label).toBe("Saved Market runs");
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PATCH", "api/categories/c1", before]]);
    session.confirm(back.token, []);
    expect(held().categories[0]).toEqual(categories[0]);
  });

  test("drops the budget type and rollover outside expenses", () => {
    const made = edit("saveCategory", { id: "c1", ...draft, kind: "transfer" });
    expect(json(made.requests[0].body)).toMatchObject({ variability: null, rollover: false });
  });

  test("creates with a post, reads again and takes the server's id", () => {
    const made = edit("saveCategory", { ...draft, name: " Pets " });
    expect(sent(made)).toEqual([
      [
        "POST",
        "api/categories",
        {
          name: "Pets",
          group: "Food",
          kind: "expense",
          variability: "fixed",
          rollover: true,
          emoji: "",
          disabled: false,
        },
      ],
    ]);
    expect(made).toMatchObject({ label: null, reread: true });
    session.confirm(made.token, ['{"id":"manual:9"}']);
    expect(held().categories.map((c: { id: string }) => c.id)).toContain("manual:9");
  });

  test.each([
    [{ name: " " }, "Name the category"],
    [{ group: "" }, "Name the group"],
    [{ name: "dining" }, "Already in Food"],
  ])("refuses %j", (over, error) => {
    expect(edit("saveCategory", { ...draft, ...over })).toEqual({ error });
  });
});

describe("hideCategory", () => {
  test("sends only what web sends and takes it back", () => {
    const made = edit("hideCategory", { id: "c1", hidden: true });
    expect(sent(made)).toEqual([["PATCH", "api/categories/c1", { disabled: true }]]);
    expect(made.label).toBe("Groceries hidden");
    expect(shown().find((c: { id: string }) => c.id === "c1").hidden).toBe(true);
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["PATCH", "api/categories/c1", { disabled: false }]]);
  });
});

describe("mergeCategory", () => {
  test("moves rows and rules at once and reverts before it is sent", () => {
    const made = edit("mergeCategory", { id: "c1", intoId: "c2" });
    expect(sent(made)).toEqual([["POST", "api/categories/c1/merge", { intoId: "c2" }]]);
    expect(made.label).toBe("Merged Groceries into Dining");
    expect(shown().map((c: { id: string; count: string }) => [c.id, c.count])).toEqual([
      ["c2", "2"],
      ["c3", "0"],
    ]);
    session.revert(made.token);
    expect(held().categories).toHaveLength(3);
    expect(shown().find((c: { id: string }) => c.id === "c1").count).toBe("1");
  });

  test("keeps the merge once confirmed", () => {
    const made = edit("mergeCategory", { id: "c1", intoId: "c2" });
    session.confirm(made.token, []);
    expect(held().transactions.map((t: { categoryId: string }) => t.categoryId)).toEqual([
      "c2",
      "c2",
    ]);
    expect(held().rules[0].actions.setCategoryId).toBe("c2");
  });

  test.each([
    ["c3", "Categories must be the same type"],
    ["c1", "A category cannot merge into itself"],
    ["zz", "Category not found"],
  ])("refuses %s", (intoId, error) => {
    expect(edit("mergeCategory", { id: "c1", intoId })).toEqual({ error });
  });
});

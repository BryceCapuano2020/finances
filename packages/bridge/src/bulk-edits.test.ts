import { beforeEach, describe, expect, test } from "vitest";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const open = (snapshot: object) => json(session.open(JSON.stringify(snapshot), TODAY));
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const view = (name: string, params: object = {}) =>
  json(session.view(name, JSON.stringify(params)));
const tagsOf = (id: string): string[] | undefined =>
  json(session.text()).transactions.find((t: { id: string }) => t.id === id).tagIds;
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);

const categories = [category("c1"), category("c2", { name: "Dining" })];
const tags = [
  { id: "g1", name: "Trip" },
  { id: "g2", name: "Cabin" },
];
const splits = [
  { categoryId: "c1", amountCents: -1000 },
  { categoryId: "c2", amountCents: -234 },
];
const rows = [
  row("t1", { splits }),
  row("t2", { tagIds: ["g2"] }),
  row("t3", { merchant: "Cafe" }),
];

beforeEach(() => {
  session.close();
  open(household({ categories, tags, transactions: rows }));
});

const moveAll = { ids: ["t1", "t2", "t3"], set: { categoryId: "c2" } };
const categoryOf = (id: string) =>
  json(session.text()).transactions.find((t: { id: string }) => t.id === id).categoryId;

describe("a change to picked rows", () => {
  test("sends every picked row that is not split, even one already there", () => {
    open(household({ categories, transactions: [row("t1", { categoryId: "c2" }), row("t2")] }));
    const made = edit("patchRows", { ids: ["t1", "t2"], set: { categoryId: "c2" } });
    expect(sent(made)).toEqual([
      ["PATCH", "api/transactions", { ids: ["t1", "t2"], set: { categoryId: "c2" } }],
    ]);
    expect(made.label).toBe("Moved 2 to Dining");
  });

  test("counts the split rows it left alone", () => {
    const made = edit("patchRows", moveAll);
    expect(sent(made)[0]?.[2]).toEqual({ ids: ["t2", "t3"], set: { categoryId: "c2" } });
    expect(made.label).toBe("Moved 2, skipped 1 split transaction");
  });

  test("sends one picked row the same way", () => {
    const made = edit("patchRows", { ids: ["t2"], set: { reviewed: true } });
    expect(sent(made)).toEqual([
      ["PATCH", "api/transactions", { ids: ["t2"], set: { reviewed: true } }],
    ]);
    expect(made.label).toBe("Marked 1 reviewed");
  });

  test("says so and sends nothing when every row is split", () => {
    const made = edit("patchRows", { ids: ["t1"], set: { categoryId: "c2" } });
    expect(made.requests).toEqual([]);
    expect(made.label).toBe("Moved 0, skipped 1 split transaction");
  });

  test("takes it back by the change id", () => {
    const made = edit("patchRows", moveAll);
    session.confirm(made.token, ['{"changeId":"ch1","skipped":[]}']);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    session.confirm(back.token, []);
    expect(categoryOf("t3")).toBe("c1");
  });

  test("puts back the rows the server skipped and says how many", () => {
    const made = edit("patchRows", moveAll);
    const settled = json(
      session.confirm(made.token, ['{"changeId":"ch1","skipped":[{"id":"t2"}]}']),
    );
    expect(settled.label).toBe("Moved 1, skipped 2 split transactions");
    expect(categoryOf("t2")).toBe("c1");
    expect(categoryOf("t3")).toBe("c2");
  });

  test("undoes nothing when the server recorded no change", () => {
    const made = edit("patchRows", moveAll);
    session.confirm(made.token, ['{"changeId":null,"skipped":[]}']);
    const back = edit("undo", { token: made.token });
    expect(back.requests).toEqual([]);
    session.confirm(back.token, []);
    expect(categoryOf("t3")).toBe("c2");
  });

  test("is taken back on the phone alone in the demo", () => {
    const made = edit("patchRows", moveAll);
    session.confirm(made.token, []);
    session.confirm(edit("undo", { token: made.token }).token, []);
    expect(categoryOf("t3")).toBe("c1");
  });
});

describe("a tag on picked rows", () => {
  test("adds it to every row in one write and takes it back by the change id", () => {
    const made = edit("tagRows", { ids: ["t1", "t2"], tagId: "g1" });
    expect(sent(made)).toEqual([
      ["PATCH", "api/transactions", { ids: ["t1", "t2"], set: {}, addTags: ["g1"] }],
    ]);
    expect(made.label).toBe("Tagged 2 #Trip");
    session.confirm(made.token, ['{"changeId":"ch1"}']);
    expect(tagsOf("t1")).toEqual(["g1"]);
    expect(tagsOf("t2")).toEqual(["g1", "g2"]);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    session.confirm(back.token, []);
    expect(tagsOf("t1")).toEqual([]);
    expect(tagsOf("t2")).toEqual(["g2"]);
  });

  test("sends no undo when the server recorded no change", () => {
    const made = edit("tagRows", { ids: ["t2"], tagId: "g2" });
    session.confirm(made.token, ['{"changeId":null}']);
    expect(edit("undo", { token: made.token }).requests).toEqual([]);
    expect(tagsOf("t2")).toEqual(["g2"]);
  });
});

describe("category choices for several rows", () => {
  test("mark none of them", () => {
    const marked = (params: object) =>
      view("categoryChoices", params).rows.filter((r: { selected: boolean }) => r.selected);
    expect(marked({})).toHaveLength(1);
    expect(marked({ unmarked: true })).toEqual([]);
  });
});

describe("picks", () => {
  test("lists every matching row and offers all of them only when the list is narrowed", () => {
    expect(view("transactionPicks")).toMatchObject({
      ids: ["t1", "t2", "t3"],
      splits: ["t1"],
      all: false,
      limit: 500,
      full: "500 is the most at once",
    });
    expect(view("transactionPicks", { query: { text: "cafe" } })).toMatchObject({
      ids: ["t3"],
      splits: [],
      all: true,
    });
    expect(view("transactionPicks", { query: { text: "nothing" } }).all).toBe(false);
  });

  test("lists them in the order they are on screen", () => {
    session.close();
    const dates = ["2030-01-03", "2030-01-12", "2030-01-08"];
    open(household({ transactions: dates.map((date, i) => row(`d${i}`, { date })) }));
    const shown = view("transactions").groups.flatMap((g: { rows: { id: string }[] }) =>
      g.rows.map((r) => r.id),
    );
    expect(shown).toEqual(["d1", "d2", "d0"]);
    expect(view("transactionPicks").ids).toEqual(shown);
  });

  test("leaves out the rows under a closed heading", () => {
    session.close();
    const transactions = [row("t1"), row("t2", { categoryId: "c2" })];
    open(household({ categories, transactions }));
    const [first] = view("transactions", { group: "category" }).groups;
    const hidden = first.rows.map((r: { id: string }) => r.id);
    const asked = { group: "category", collapsed: [first.key], query: { text: "market" } };
    const picks = view("transactionPicks", asked);
    expect(picks.ids).toEqual(["t1", "t2"].filter((id) => !hidden.includes(id)));
    expect(picks.all).toBe(true);
    expect(view("transactionPicks", { collapsed: [first.key] }).ids).toHaveLength(2);
  });

  test("offers no select all past the most at once", () => {
    session.close();
    open(household({ transactions: Array.from({ length: 501 }, (_, i) => row(`r${i}`)) }));
    const picks = view("transactionPicks", { query: { text: "market" } });
    expect(picks.ids).toHaveLength(501);
    expect(picks.all).toBe(false);
  });
});

import { beforeEach, describe, expect, test } from "vitest";
import { call } from "./call.ts";
import { account, category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const open = (snapshot: object) => json(session.open(JSON.stringify(snapshot), TODAY));
const edit = (name: string, input: object) => json(session.edit(name, JSON.stringify(input)));
const view = (name: string, params: object = {}) =>
  json(session.view(name, JSON.stringify(params)));
const held = () => json(session.text());
const rows = () =>
  view("transactions").groups.flatMap((g: { rows: { id: string }[] }) => g.rows.map((r) => r.id));
const shownRow = (id: string) =>
  view("transactions")
    .groups.flatMap((g: { rows: { id: string }[] }) => g.rows)
    .find((r: { id: string }) => r.id === id);
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const categories = [category("c1"), category("c2", { name: "Dining" })];

beforeEach(() => {
  session.close();
  open(household({ categories }));
});

describe("patch", () => {
  test("shows a category at once, sends what web sends and takes it back", () => {
    const made = edit("patch", { ids: ["t1"], set: { categoryId: "c2" } });
    expect(sent(made)).toEqual([["PATCH", "api/transactions/t1", { categoryId: "c2" }]]);
    expect(made.label).toBe("Market set to Dining");
    expect(shownRow("t1").category.text).toBe("Dining");
    session.confirm(made.token, []);
    expect(held().transactions[0]).toMatchObject({ categoryId: "c2", categoryFromUser: true });
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([
      ["PATCH", "api/transactions/t1", { categoryId: "c1", categoryFromUser: false }],
    ]);
    expect(back.label).toBeNull();
    session.confirm(back.token, []);
    expect(held().transactions[0]).toMatchObject({ categoryId: "c1", categoryFromUser: false });
  });

  test("undoes an edit only once", () => {
    const made = edit("patch", { ids: ["t1"], set: { reviewed: true } });
    edit("undo", { token: made.token });
    expect(edit("undo", { token: made.token })).toEqual({ error: "Nothing to undo" });
  });

  test("sends several rows as one change and undoes it by its change id", () => {
    const made = edit("patch", { ids: ["t1", "t2"], set: { reviewed: true } });
    expect(sent(made)).toEqual([
      ["PATCH", "api/transactions", { ids: ["t1", "t2"], set: { reviewed: true } }],
    ]);
    session.confirm(made.token, ['{"changeId":"ch1","skipped":0}']);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch1/undo", null]]);
    expect(shownRow("t1").reviewed).toBe(false);
  });

  test("leaves split rows out of a category change", () => {
    const splits = [
      { categoryId: "c1", amountCents: -1000 },
      { categoryId: "c2", amountCents: -234 },
    ];
    open(household({ categories, transactions: [row("t1", { splits }), row("t2")] }));
    const made = edit("patch", { ids: ["t1", "t2"], set: { categoryId: "c2" } });
    expect(sent(made)).toEqual([["PATCH", "api/transactions/t2", { categoryId: "c2" }]]);
    expect(edit("patch", { ids: ["t1"], set: { categoryId: "c2" } })).toEqual({
      error: "Split rows keep their categories",
    });
  });

  test("sends nothing when nothing changes", () => {
    const made = edit("patch", { ids: ["t1"], set: { reviewed: false } });
    expect(made.requests).toEqual([]);
    expect(made.label).toBeNull();
  });

  test("includes an excluded row again by removing the mark on undo", () => {
    const made = edit("patch", { ids: ["t1"], set: { countAsSpending: false } });
    expect(made.label).toBe("Excluded Market");
    expect(shownRow("t1").tags).toContain("Excluded");
    session.confirm(made.token, []);
    expect(sent(edit("undo", { token: made.token }))).toEqual([
      ["PATCH", "api/transactions/t1", { countAsSpending: null }],
    ]);
    expect(shownRow("t1").tags).not.toContain("Excluded");
  });

  test("refuses a date after today", () => {
    expect(edit("patch", { ids: ["t1"], set: { date: "2030-02-01" } })).toHaveProperty("error");
  });
});

describe("tags", () => {
  test("adds a tag, takes the server id and sets it on the row", () => {
    const added = edit("addTag", { name: "#Trip" });
    expect(sent(added)).toEqual([["POST", "api/tags", { name: "Trip" }]]);
    session.confirm(added.token, ['{"id":"manual:tag1","name":"Trip"}']);
    const made = edit("tags", { id: "t1", tagIds: ["manual:tag1"] });
    expect(sent(made)).toEqual([["PUT", "api/transactions/t1/tags", { tagIds: ["manual:tag1"] }]]);
    expect(made.label).toBe("Tagged #Trip");
    expect(shownRow("t1").tags).toEqual(["#Trip"]);
    session.confirm(made.token, []);
    expect(sent(edit("undo", { token: made.token }))).toEqual([
      ["PUT", "api/transactions/t1/tags", { tagIds: [] }],
    ]);
  });
});

describe("payback", () => {
  const snapshot = household({
    categories,
    transactions: [
      row("charge", { amountCents: -8000, date: "2030-01-08" }),
      row("back", { amountCents: 4000, merchant: "Dana", rawDescription: "Venmo from Dana" }),
    ],
  });
  const link = { id: "back", chargeId: "charge", paybackId: "back" };

  test("links and reviews at once, and undo removes the link the server made", () => {
    open(snapshot);
    const made = edit("payback", link);
    expect(sent(made)).toEqual([
      ["POST", "api/payback-links", { chargeId: "charge", paybackId: "back" }],
      ["PATCH", "api/transactions/back", { reviewed: true }],
    ]);
    expect(shownRow("back").reviewed).toBe(true);
    expect(view("transaction", { id: "back" }).payback.linked.id).toBe("charge");
    session.confirm(made.token, ['{"id":"manual:link1"}', "{}"]);
    expect(held().paybackLinks).toEqual([
      { id: "manual:link1", chargeId: "charge", paybackId: "back", confirmed: true },
    ]);
    const undo = edit("undo", { token: made.token });
    expect(sent(undo)).toEqual([
      ["PATCH", "api/transactions/back", { reviewed: false }],
      ["DELETE", "api/payback-links/manual:link1", null],
    ]);
    expect(held().transactions[1].reviewed).toBe(true);
    expect(view("transaction", { id: "back" }).payback.linked).toBeNull();
  });

  test("does not come back as an open card while the link is saving (#1130)", () => {
    open(snapshot);
    const before = view("review");
    edit("payback", link);
    const after = view("review", { visit: before.visit });
    const at = before.visit.findIndex((v: { id: string }) => v.id === "back");
    expect(after.progress[at]).toBe("done");
    expect(after.card?.id).not.toBe("back");
  });

  test("brings the card back when the save fails", () => {
    open(snapshot);
    const made = edit("payback", link);
    session.revert(made.token);
    expect(view("review").visit.map((v: { id: string }) => v.id)).toContain("back");
    expect(held().paybackLinks ?? []).toEqual([]);
  });
});

describe("rule", () => {
  test("saves a rule, confirms the matching cards and undoes both", () => {
    open(household({ categories }));
    const made = edit("rule", { id: "t1", visit: view("review").visit });
    expect(made.requests.map((r: { method: string; path: string }) => [r.method, r.path])).toEqual([
      ["POST", "api/rules"],
      ["PATCH", "api/transactions/t1"],
      ["PATCH", "api/transactions/t2"],
    ]);
    expect(made.label).toBe("Rule saved for Market. 1 updated");
    expect(view("review").count).toBeNull();
    session.confirm(made.token, ['{"id":"manual:rule1"}', "{}", "{}"]);
    expect(held().rules.map((r: { id: string }) => r.id)).toEqual(["manual:rule1"]);
    const undo = edit("undo", { token: made.token });
    expect(sent(undo).at(-1)).toEqual(["DELETE", "api/rules/manual:rule1", null]);
    expect(view("review").count.value).toBe(2);
  });
});

describe("older rows", () => {
  const old = row("old", { date: "2026-03-02", reviewed: true });

  test("asks for the rows before the loaded year, page by page", () => {
    const first = json(session.olderRequest("{}"));
    expect(first.request.method).toBe("GET");
    expect(first.request.path).toMatch(
      /^api\/transactions\?from=2000-01-01&to=\d{4}-\d{2}-\d{2}&limit=500$/,
    );
    json(session.addOlder("{}", JSON.stringify([old])));
    expect(rows()).toEqual(["t2", "t1", "old"]);
    expect(json(session.olderRequest("{}"))).toEqual({ request: null });
    expect(held().transactions).toHaveLength(2);
  });

  test("carries the filter to the server and edits an older row", () => {
    const query = { query: { text: "a & b", categoryIds: ["c1"], reviewed: true } };
    expect(json(session.olderRequest(JSON.stringify(query))).request.path).toContain(
      "text=a%20%26%20b&categoryId=c1&reviewed=true&",
    );
    session.addOlder("{}", JSON.stringify([old]));
    const made = edit("patch", { ids: ["old"], set: { reviewed: false } });
    expect(shownRow("old").reviewed).toBe(false);
    expect(view("transaction", { id: "old" }).id).toBe("old");
    session.revert(made.token);
    expect(shownRow("old").reviewed).toBe(true);
  });

  test("does not put an older row in Review", () => {
    session.addOlder("{}", JSON.stringify([{ ...old, reviewed: false }]));
    expect(view("reviewCount").count).toBe(2);
  });
});

describe("accounts", () => {
  test("lists the account filter as web does", () => {
    open(household({ accounts: [account("a1", { userName: "Joint" })] }));
    expect(view("transactions").filters.accounts[0].name).toBe("Joint");
  });
});

describe("when a save fails", () => {
  test("a failed undo can be tried again", () => {
    const made = edit("patch", { ids: ["t1"], set: { reviewed: true } });
    session.confirm(made.token, []);
    const back = edit("undo", { token: made.token });
    session.revert(back.token);
    expect(edit("undo", { token: made.token }).requests).toHaveLength(1);
  });

  test("a category pick on a split card marks it reviewed and keeps the split", () => {
    const splits = [
      { categoryId: "c1", amountCents: -1000 },
      { categoryId: "c2", amountCents: -234 },
    ];
    open(household({ categories, transactions: [row("t1", { splits, categoryId: null })] }));
    const made = edit("patch", { ids: ["t1"], set: { categoryId: "c1", reviewed: true } });
    expect(made.requests).toEqual([
      { method: "PATCH", path: "api/transactions/t1", body: '{"reviewed":true}' },
    ]);
  });
});

test("split lines shown in whole dollars add up to the shown amount", () => {
  const splits = [
    { categoryId: "c1", amountCents: -138 },
    { categoryId: "c2", amountCents: -137 },
  ];
  open(
    household({
      categories,
      transactions: [row("t1", { amountCents: -275, splits, categoryId: null })],
    }),
  );
  const shown = view("transaction", { id: "t1" }).splits;
  expect(shown.map((l: { amount: string }) => l.amount)).toEqual(["$2", "$1"]);
});

describe("delete", () => {
  test("hides the row at once, sends what web sends and can be taken back first", () => {
    const made = edit("delete", { id: "t1" });
    expect(made.label).toBe("Deleted Market");
    expect(sent(made)).toEqual([["DELETE", "api/transactions", { ids: ["t1"], unlink: true }]]);
    expect(rows()).toEqual(["t2"]);
    session.revert(made.token);
    expect(rows()).toEqual(["t2", "t1"]);
  });

  test("stays gone once the server has it", () => {
    const made = edit("delete", { id: "t1" });
    session.confirm(made.token, []);
    expect(held().transactions.map((t: { id: string }) => t.id)).toEqual(["t2"]);
  });
});

describe("linking a payback from the detail sheet", () => {
  const credit = () =>
    open(
      household({
        categories,
        transactions: [
          row("t1", { amountCents: -4000, merchant: "Ramen" }),
          row("t2", { date: "2030-01-11", amountCents: 1500, categoryId: null }),
        ],
        paybackLinks: [],
      }),
    );

  test("offers the charges web offers", () => {
    credit();
    expect(view("transaction", { id: "t2" }).payback.choices).toEqual([
      { id: "t1", title: "Ramen", hint: "Jan 10 $40" },
    ]);
  });

  test("links at once, and undo removes the server's link", () => {
    credit();
    const made = edit("link", { id: "t2", chargeId: "t1" });
    expect(made.label).toBe("Payback linked");
    expect(sent(made)).toEqual([
      ["POST", "api/payback-links", { chargeId: "t1", paybackId: "t2" }],
    ]);
    session.confirm(made.token, ['{"id":"l9"}']);
    expect(view("transaction", { id: "t2" }).payback.linked.title).toBe("Ramen");
    expect(sent(edit("undo", { token: made.token }))).toEqual([
      ["DELETE", "api/payback-links/l9", null],
    ]);
  });

  test("removes a link and can put it back", () => {
    credit();
    session.confirm(edit("link", { id: "t2", chargeId: "t1" }).token, ['{"id":"l9"}']);
    const gone = edit("link", { id: "t2", chargeId: null });
    expect(gone.label).toBe("Payback removed");
    expect(sent(gone)).toEqual([["DELETE", "api/payback-links/l9", null]]);
    session.confirm(gone.token, []);
    expect(sent(edit("undo", { token: gone.token }))).toEqual([
      ["POST", "api/payback-links", { chargeId: "t1", paybackId: "t2" }],
    ]);
  });
});

describe("bills", () => {
  test("Add bill and Recurring send what web sends", () => {
    open(household({ categories, transactions: [row("t1")], schedule: [] }));
    expect(view("transaction", { id: "t1" }).addBill).toBe("Add bill");
    const made = edit("addBill", { id: "t1" });
    expect(sent(made)).toEqual([
      ["POST", "api/recurring/bills", { transactionId: "t1", isBill: true }],
    ]);
    expect(made.label).toBeNull();
    const shown = view("transaction", { id: "t1" });
    expect(shown.addBill).toBeNull();
    const toggle = shown.toggles.find((t: { key: string }) => t.key === "recurring");
    expect(toggle.on).toBe(true);
    const off = edit("recurring", { id: "t1", on: false });
    const [[method, path, body]] = sent(off) as [[string, string, { decisions: object[] }]];
    expect([method, path]).toEqual(["POST", "api/schedule/decide"]);
    expect(body.decisions).toMatchObject([{ decision: "dismiss" }]);
    expect(view("transaction", { id: "t1" }).addBill).toBe("Add bill");
  });
});

describe("splits", () => {
  const whole = () =>
    open(household({ categories, transactions: [row("t1", { amountCents: -2501 })] }));

  test("drafts the lines web drafts and only saves a settled split", () => {
    whole();
    const first = view("splitDraft", { id: "t1" });
    expect(first.lines.map((l: { name: string; text: string }) => [l.name, l.text])).toEqual([
      ["Groceries", "12.5"],
      ["Uncategorized", ""],
    ]);
    expect([first.rest, first.save?.length]).toEqual(["$12.51", 2]);
    const over = view("splitDraft", {
      id: "t1",
      draft: [
        { categoryId: "c1", text: "30" },
        { categoryId: null, text: "" },
      ],
    });
    expect([over.rest, over.caution, over.save]).toEqual(["$4.99 over", true, null]);
  });

  test("saves with web's request and undo puts the old lines back", () => {
    whole();
    const lines = [
      { categoryId: "c1", amountCents: -1000 },
      { categoryId: "c2", amountCents: -1501 },
    ];
    const made = edit("split", { id: "t1", lines });
    expect(made.label).toBe("Split saved");
    expect(sent(made)).toEqual([["PUT", "api/transactions/t1/split", { lines }]]);
    expect(shownRow("t1").category.text).toBe("Split");
    session.confirm(made.token, []);
    expect(sent(edit("undo", { token: made.token }))).toEqual([
      ["PUT", "api/transactions/t1/split", { lines: [] }],
    ]);
  });
});

describe("amount range", () => {
  test("reads typed dollars and filters by them", () => {
    expect(view("amount", { text: "12.50" })).toEqual({ cents: 1250, text: "12.5" });
    expect(view("amount", { cents: 5000 })).toEqual({ cents: 5000, text: "50" });
    expect(view("amount", { text: "abc" })).toEqual({ cents: null, text: "" });
    const out = view("transactions", { query: { minCents: 5000 } });
    expect(out.groups).toEqual([]);
    expect(out.filters.chips).toEqual([{ key: "minCents", label: "Min $50" }]);
  });
});

describe("saved filters", () => {
  const coffee = { id: "f1", name: "Coffee", query: { categoryIds: ["c2"] } };
  const listed = (query: object = {}) => view("savedFilters", { query }).filters;

  test("toggle on and off over the current query", () => {
    session.put("savedFilters", JSON.stringify([coffee]));
    expect(listed({ text: "a" })).toEqual([
      { id: "f1", name: "Coffee", on: false, query: { text: "a", categoryIds: ["c2"] } },
    ]);
    expect(listed({ text: "a", categoryIds: ["c2"] })[0]).toMatchObject({
      on: true,
      query: { text: "a" },
    });
    open(household({ categories }));
    expect(listed()).toHaveLength(1);
    expect(view("savedFilters", { query: {}, name: "coffee" }).problem).toBe("Name taken");
  });

  test("saving and deleting around a filter from a newer build keeps every key", () => {
    const query = { direction: "out", exceptSomething: ["c2"] };
    session.put("savedFilters", JSON.stringify([coffee, { id: "f2", name: "Not Dining", query }]));
    expect(listed()[1]).toEqual({
      id: "f2",
      name: "Not Dining",
      on: false,
      note: "Update the app",
    });
    edit("saveFilter", { name: "Out", query: { direction: "out" } });
    const gone = edit("deleteFilter", { id: "f2" });
    session.confirm(gone.token, []);
    expect(sent(edit("undo", { token: gone.token }))).toEqual([
      ["POST", "api/saved-filters", { name: "Not Dining", query }],
    ]);
    expect(listed()[1].note).toBe("Update the app");
  });

  test("save and delete send what web sends, and a delete can be undone", () => {
    const query = { direction: "out" };
    const made = edit("saveFilter", { name: "Out", query });
    expect(sent(made)).toEqual([["POST", "api/saved-filters", { name: "Out", query }]]);
    session.confirm(made.token, ['{"id":"f9"}']);
    const gone = edit("deleteFilter", { id: "f9" });
    expect(sent(gone)).toEqual([["DELETE", "api/saved-filters/f9", null]]);
    expect(gone.label).toBe("Deleted Out");
    expect(listed()).toEqual([]);
    session.confirm(gone.token, []);
    expect(sent(edit("undo", { token: gone.token }))).toEqual([
      ["POST", "api/saved-filters", { name: "Out", query }],
    ]);
    expect(listed()).toHaveLength(1);
  });
});

describe("review insights", () => {
  test("shows them and dismisses the way web does", () => {
    const insight = { key: "a b", title: "Dining up", figures: [], subjectIds: [] };
    session.put("insights", JSON.stringify([insight]));
    expect(view("review").insights.map((i: { label: string }) => i.label)).toEqual(["Dining up"]);
    const made = edit("dismissInsight", { key: "a b" });
    expect(made.label).toBe("Dismissed Dining up");
    expect(sent(made)).toEqual([["POST", "api/insights/a%20b/dismiss", null]]);
    expect(view("review").insights).toEqual([]);
  });
});

test("demo mode opens with saved filters and insights", () => {
  const demo = json(call("demo", "{}"));
  session.close();
  session.open(demo.text, demo.today);
  expect(view("savedFilters", { query: {} }).filters.map((f: { name: string }) => f.name)).toEqual([
    "Big charges",
  ]);
  expect(view("review").insights.map((i: { label: string }) => i.label)).toEqual([
    "Rent",
    "Idle cash",
  ]);
});

describe("older rows are read again", () => {
  const params = JSON.stringify({ query: {} });
  const old = (merchant: string) => [row("o1", { date: "2029-01-05", merchant })];
  const load = () => {
    const first = json(session.olderRequest(params)).request.path;
    session.addOlder(params, JSON.stringify(old("Old name")));
    return first;
  };

  test("asks for the same pages and takes what the server holds now", () => {
    const first = load();
    expect(json(session.rereadStart()).request.path).toBe(first);
    expect(shownRow("o1").title).toBe("Old name");
    expect(json(session.rereadAdd(JSON.stringify(old("New name")))).request).toBeNull();
    expect(shownRow("o1").title).toBe("New name");
    session.rereadStart();
    session.rereadAdd("[]");
    expect(shownRow("o1")).toBeUndefined();
  });

  test("keeps an edit the server confirmed while the pages were on their way", () => {
    load();
    session.rereadStart();
    session.confirm(edit("patch", { ids: ["o1"], set: { notes: "kept" } }).token, []);
    session.rereadAdd(JSON.stringify(old("Old name")));
    expect(view("transaction", { id: "o1" }).notes).toBe("kept");
  });

  test("has nothing to ask when nothing older was loaded", () => {
    expect(json(session.rereadStart()).request).toBeNull();
  });
});

describe("the total of a searched list", () => {
  const path = () => view("transactions", { query: { text: "a" } }).listTotalPath;

  test("leaves out a row whose delete has not been sent", () => {
    expect(path()).toBe("api/transactions/total?text=a");
    const made = edit("delete", { id: "t1" });
    expect(path()).toBe("api/transactions/total?text=a&without=t1");
    session.confirm(made.token, ["{}"]);
    expect(path()).toBe("api/transactions/total?text=a");
  });
});

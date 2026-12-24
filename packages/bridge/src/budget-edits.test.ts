import { beforeEach, describe, expect, test } from "vitest";
import { entry } from "../../core/src/testkit/schedule.ts";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const MONTH = "2030-01";
const json = (text: string) => JSON.parse(text);
const tokens: number[] = [];
const edit = (name: string, input: object) => {
  const made = json(session.edit(name, JSON.stringify(input)));
  if (made.token) tokens.push(made.token);
  return made;
};
const view = (name: string, params: object = {}) =>
  json(session.view(name, JSON.stringify(params)));
const held = () => {
  for (const token of tokens) session.confirm(token, []);
  return json(session.text());
};
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const undo = (made: { token: number }) => {
  session.confirm(made.token, []);
  return edit("undo", { token: made.token });
};

const categories = [
  category("c1"),
  category("c2", { name: "Dining" }),
  category("trip", { name: "Travel", variability: "non_monthly" }),
];
const budget = [{ month: MONTH, categoryId: "c1", plannedCents: 30_000, rolloverCents: 0 }];

const open = (over: object = {}) => {
  session.close();
  tokens.length = 0;
  session.open(
    JSON.stringify(
      household({
        categories,
        budget,
        transactions: [row("t1"), row("t2", { categoryId: "c2" })],
        preferences: { planCompare: "plan" } as never,
        ...over,
      }),
    ),
    TODAY,
  );
};

const planOf = (id: string) => {
  const screen = view("budget", { month: MONTH });
  const groups = [screen.flexible, screen.unplanned, screen.unused].filter(Boolean);
  return groups.flatMap((g) => g.rows).find((r: { id: string }) => r.id === id)?.cell;
};

const lines = () =>
  held().budget.map((l: { categoryId: string; plannedCents: number }) => [
    l.categoryId,
    l.plannedCents,
  ]);

beforeEach(() => open());

describe("budgetPlan", () => {
  test("shows a typed amount at once, sends what web sends and takes it back", () => {
    const made = edit("budgetPlan", { month: MONTH, key: "row:c1", text: "400" });
    expect(sent(made)).toEqual([["PUT", "api/budget/2030-01/c1", { plannedCents: 40_000 }]]);
    expect(made.label).toBe("Plan saved");
    expect(planOf("c1").text).toBe("$400");
    const back = undo(made);
    expect(sent(back)).toEqual([["PUT", "api/budget/2030-01/c1", { plannedCents: 30_000 }]]);
    expect(planOf("c1").text).toBe("$300");
  });

  test("an empty field clears the plan and says so", () => {
    const made = edit("budgetPlan", { month: MONTH, key: "row:c1", text: "" });
    expect(sent(made)).toEqual([["PUT", "api/budget/2030-01/c1", { plannedCents: 0 }]]);
    expect(made.label).toBe("Groceries plan cleared");
  });

  test("undo of a first amount on a line that had none deletes the line", () => {
    const made = edit("budgetPlan", { month: MONTH, key: "row:c2", text: "50", opened: false });
    expect(sent(made)).toEqual([["PUT", "api/budget/2030-01/c2", { plannedCents: 5000 }]]);
    const back = undo(made);
    expect(sent(back)).toEqual([["DELETE", "api/budget/2030-01/c2", null]]);
    expect(lines()).toEqual([["c1", 30_000]]);
  });

  test("the same amount sends nothing and offers no undo", () => {
    const made = edit("budgetPlan", { month: MONTH, key: "row:c1", text: "300.00" });
    expect(sent(made)).toEqual([]);
    expect(made.label).toBeNull();
  });

  test("refuses text that is not money and leaves the plan alone", () => {
    expect(edit("budgetPlan", { month: MONTH, key: "row:c1", text: "lots" }).error).toContain(
      "Invalid",
    );
    expect(
      edit("budgetPlan", { month: MONTH, key: "row:c1", text: "99999999999" }).error,
    ).toContain("Too large");
    expect(lines()).toEqual([["c1", 30_000]]);
  });

  test("refuses a closed month and an unknown row", () => {
    expect(edit("budgetPlan", { month: "2029-12", key: "row:c1", text: "1" }).error).toBeTruthy();
    expect(edit("budgetPlan", { month: MONTH, key: "row:nope", text: "1" }).error).toBeTruthy();
  });

  test("a failed save takes the amount back", () => {
    const made = edit("budgetPlan", { month: MONTH, key: "row:c1", text: "400" });
    session.revert(made.token);
    expect(planOf("c1").text).toBe("$300");
  });

  test("a later amount survives the undo of nothing it did not touch", () => {
    const first = edit("budgetPlan", { month: MONTH, key: "row:c1", text: "400" });
    session.confirm(first.token, []);
    const second = edit("budgetPlan", { month: MONTH, key: "row:c2", text: "80" });
    session.confirm(second.token, []);
    edit("undo", { token: first.token });
    expect(planOf("c2").text).toBe("$80");
    expect(planOf("c1").text).toBe("$300");
  });
});

describe("turning a line off", () => {
  const off = () => held().budgetSettings?.offCategoryIds ?? [];

  test("sends the settings and turns it back on", () => {
    const made = edit("budgetOff", { id: "c1" });
    expect(sent(made)).toEqual([
      [
        "PUT",
        "api/budget-settings",
        { savingsTargetCents: 0, offCategoryIds: ["c1"], sinkingFunds: [] },
      ],
    ]);
    expect(made.label).toBe("Turned off Groceries");
    expect(view("budget", { month: MONTH }).turnedOff).toEqual([{ id: "c1", name: "Groceries" }]);
    undo(made);
    expect(off()).toEqual([]);
  });

  test("undo keeps a line turned off later", () => {
    const first = edit("budgetOff", { id: "c1" });
    session.confirm(first.token, []);
    const second = edit("budgetOff", { id: "c2" });
    session.confirm(second.token, []);
    edit("undo", { token: first.token });
    expect(off()).toEqual(["c2"]);
  });

  test("turning a turned off line on says so", () => {
    edit("budgetOff", { id: "c1" });
    expect(edit("budgetOff", { id: "c1" }).label).toBe("Turned on Groceries");
  });
});

describe("sinking funds", () => {
  const funds = () => held().budgetSettings?.sinkingFunds ?? [];

  test.each(["", " ", "no"])("a target typed as %j is refused and keeps the old one", (typed) => {
    open({ budget: [] });
    edit("budgetFund", { id: "trip" });
    edit("budgetFund", { id: "trip", target: "1,200.50" });
    expect(edit("budgetFund", { id: "trip", target: typed }).error).toBe("Invalid");
    expect(funds()[0]?.targetCents).toBe(120_050);
  });

  test("adds a fund due in 180 days, edits it and removes it with undo", () => {
    const added = edit("budgetFund", { id: "trip" });
    expect(funds()).toEqual([{ categoryId: "trip", targetCents: 0, dueDate: "2030-07-14" }]);
    expect(added.label).toBe("Added Travel");
    expect(sent(added)[0]?.slice(0, 2)).toEqual(["PUT", "api/budget-settings"]);

    edit("budgetFund", { id: "trip", target: "1,200.50" });
    edit("budgetFund", { id: "trip", due: "2030-09-01" });
    expect(funds()).toEqual([{ categoryId: "trip", targetCents: 120_050, dueDate: "2030-09-01" }]);

    const removed = edit("budgetFund", { id: "trip", remove: true });
    expect(removed.label).toBe("Removed Travel");
    expect(funds()).toEqual([]);
    undo(removed);
    expect(funds()).toEqual([{ categoryId: "trip", targetCents: 120_050, dueDate: "2030-09-01" }]);
  });

  test("refuses a bad target, a bad date and an unknown category", () => {
    edit("budgetFund", { id: "trip" });
    expect(edit("budgetFund", { id: "trip", target: "x" }).error).toBeTruthy();
    expect(edit("budgetFund", { id: "trip", due: "soon" }).error).toBeTruthy();
    expect(edit("budgetFund", { id: "gone" }).error).toBeTruthy();
  });
});

describe("saving a suggested budget", () => {
  const history = ["2029-10", "2029-11", "2029-12"].flatMap((month, i) => [
    row(`a${i}`, { date: `${month}-05`, amountCents: -20_000 }),
    row(`b${i}`, { date: `${month}-06`, amountCents: -9000, categoryId: "c2" }),
  ]);

  test("writes the drafted lines and undo clears them", () => {
    open({ budget: [], transactions: history });
    const suggestion = view("budgetSuggest", { month: MONTH });
    expect(suggestion.lines.map((l: { id: string }) => l.id).sort()).toEqual(["c1", "c2"]);
    const made = edit("budgetSuggested", { month: MONTH, draft: { c2: "75" } });
    const [method, path, body] = sent(made)[0] as [string, string, { lines: object[] }];
    expect([method, path]).toEqual(["PUT", "api/budget/2030-01"]);
    expect(body.lines).toContainEqual({ categoryId: "c2", plannedCents: 7500 });
    expect(made.label).toBe("Budget saved");
    const back = undo(made);
    expect((sent(back)[0]?.[2] as { lines: object[] } | undefined)?.lines).toContainEqual({
      categoryId: "c2",
      plannedCents: null,
    });
    expect(held().budget).toEqual([]);
  });

  test.each(["", "no"])("an amount typed as %j keeps the suggestion, as web does", (typed) => {
    open({ budget: [], transactions: history });
    const made = edit("budgetSuggested", { month: MONTH, draft: { c2: typed } });
    expect(made.error).toBeUndefined();
    const [, , body] = sent(made)[0] as [string, string, { lines: object[] }];
    const { lines } = body;
    expect(lines).toContainEqual({ categoryId: "c2", plannedCents: 9000 });
  });
});

test("the compare choice is saved as web saves it, with no undo", () => {
  const made = edit("budgetCompare", { value: "avg" });
  expect(sent(made)).toEqual([["PATCH", "api/preferences", { planCompare: "avg" }]]);
  expect(made.label).toBeNull();
  expect(view("budget", { month: MONTH }).views[0].selected).toBe(true);
});

const power = entry({
  id: "manual:power",
  name: "Power",
  amountCents: -5000,
  anchor: "2030-01-20",
  categoryId: "p",
  cadence: { every: "month", interval: 1, day: 20 },
});
const billHome = (variability: "fixed" | "flexible") =>
  open({
    categories: [category("p", { name: "Utilities", variability })],
    budget: [{ month: MONTH, categoryId: "p", plannedCents: 8000, rolloverCents: 0 }],
    schedule: [power],
  });
const billRow = () => view("budget", { month: MONTH }).bills.rows[0];
const page = () => view("bill", { id: billRow().opensId, month: MONTH });

describe("the bill page plan", () => {
  test("writes the category line web writes, not the price", () => {
    billHome("fixed");
    expect(page().page.plan.input).toBe("80");
    const made = edit("billPlan", { month: MONTH, id: billRow().opensId, text: "90" });
    expect(sent(made)).toEqual([["PUT", "api/budget/2030-01/p", { plannedCents: 9000 }]]);
    expect(made.label).toBe("Plan saved");
    expect(page().page.plan.text).toBe("$90");
    expect(sent(undo(made))).toEqual([["PUT", "api/budget/2030-01/p", { plannedCents: 8000 }]]);
  });

  test("changes nothing when the shown amount is saved again", () => {
    billHome("fixed");
    const made = edit("billPlan", { month: MONTH, id: billRow().opensId, text: "80" });
    expect(made.requests).toEqual([]);
    expect(made.label).toBeNull();
  });
});

describe("a marked bill", () => {
  test("opens its own page from the Bills card", () => {
    billHome("flexible");
    expect(billRow().opensId).toBe("manual:power");
    expect(page().missing).toBeNull();
  });
});

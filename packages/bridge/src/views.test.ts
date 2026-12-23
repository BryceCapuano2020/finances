import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { beforeEach, describe, expect, test } from "vitest";
import { account, category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const JANUARY = { kind: "month", start: "2030-01-01", end: "2030-01-31" };
const open = (snapshot: object, today = TODAY) => session.open(JSON.stringify(snapshot), today);
const view = (name: string, params: object = {}) =>
  JSON.parse(session.view(name, JSON.stringify(params)));
const list = () =>
  view("transactions").groups.flatMap((g: { rows: object[] }) => g.rows) as {
    id: string;
    title: string;
    amount: { text: string; tone: string | null };
    category: { text: string };
  }[];
const queue = () => view("review").visit;

beforeEach(() => session.close());

describe("names", () => {
  test("uses the owner's account name and the cleaned bank name", () => {
    open(
      household({
        accounts: [
          account("a1", { userName: "Joint" }),
          account("a2", { name: "Cash Card (...0000)", type: "credit" }),
        ],
      }),
    );
    expect(view("transaction", { id: "t1" }).source[0].value).toBe("Joint");
    const names = view("wealth").groups.flatMap((g: { rows: { name: string }[] }) =>
      g.rows.map((a) => a.name),
    );
    expect(names).toEqual(["Joint", "Cash Card 0000"]);
  });

  test("shows the name a list shows on web", () => {
    open(household({ transactions: [row("t1", { merchant: "SQ *CORNER CAFE 0042" })] }));
    expect(list()[0]?.title).not.toContain("SQ *");
  });
});

describe("cents", () => {
  const amounts = () => [
    list()[0]?.amount.text,
    view("transaction", { id: "t2" }).amount.text,
    view("wealth").netWorth.value,
    view("account", { id: "a1" }).account.balance,
    view("budget", { month: "2030-01" }).flexible.rows[0].cell.text,
  ];

  test("follows the preference in the snapshot", () => {
    open(household({ preferences: { planCompare: "plan" } as never }));
    expect(amounts()).toEqual(["$12", "$12", "$2,500", "$2,500", "$300"]);
    open(household({ preferences: { showCents: true, planCompare: "plan" } as never }));
    expect(amounts()).toEqual(["$12.34", "$12.34", "$2,500.00", "$2,500.00", "$300.00"]);
    expect(view("overview", { period: JANUARY }).headline.value).toBe("$24.68");
  });
});

describe("lists", () => {
  test("drops the pending twin of a posted row and keeps two of the same charge", () => {
    open(
      household({
        transactions: [
          row("p", { pending: true }),
          row("t1"),
          row("t2"),
          row("old", { date: "2029-12-01" }),
        ],
      }),
    );
    expect(list().map((r) => r.id)).toEqual(["t1", "t2", "old"]);
  });

  test("marks money in, transfers and excluded rows", () => {
    open(
      household({
        categories: [
          category("c1"),
          category("pay", { kind: "income" }),
          category("move", { kind: "transfer" }),
        ],
        transactions: [
          row("a", { amountCents: 5000, categoryId: "pay" }),
          row("b", { amountCents: -5000, categoryId: "move", date: "2030-01-09" }),
          row("c", { date: "2030-01-08", countAsSpending: false }),
          row("d", { date: "2030-01-07", categoryId: null }),
        ],
      }),
    );
    expect(list().map((r) => r.amount)).toEqual([
      { text: "+$50", tone: "in" },
      { text: "$50", tone: "muted" },
      { text: "$12", tone: "muted" },
      { text: "$12", tone: null },
    ]);
    expect(list()[3]?.category.text).toBe("Uncategorized");
  });

  test("leaves hidden, closed and imported total accounts out", () => {
    open(
      household({
        accounts: [
          account("a1"),
          account("h", { hidden: true }),
          account("c", { closedOn: "2029-05-01" }),
          account("monarch:history-total", { type: "other" }),
        ],
      }),
    );
    const ids = (name: string) =>
      view(name).groups.flatMap((g: { rows?: { id: string }[]; accounts?: { id: string }[] }) =>
        (g.rows ?? g.accounts ?? []).map((a) => a.id),
      );
    expect(ids("wealth")).toEqual(["a1"]);
    expect(ids("accounts")).toEqual(["a1"]);
  });

  test("shows what a debt owes with no minus and keeps it on an overdrawn account", () => {
    open(
      household({
        accounts: [
          account("card", { type: "credit", balanceCents: -123_456 }),
          account("loan", { type: "loan", balanceCents: -123_456 }),
          account("cash", { balanceCents: -123_456 }),
        ],
      }),
    );
    const balance = (id: string) => view("account", { id }).account.balance;
    expect(["card", "loan", "cash"].map(balance)).toEqual(["$1,235", "$1,235", "-$1,235"]);
  });

  test("an empty household has empty screens", () => {
    open(household({ accounts: [], categories: [], transactions: [], budget: [] }));
    expect(list()).toEqual([]);
    expect(view("wealth").groups).toEqual([]);
    expect(queue()).toEqual([]);
    expect(view("firstRow", { page: "review" })).toEqual({ kind: null, id: null });
    expect(view("transaction", { id: "t1" })).toEqual({
      id: "t1",
      missing: "Transaction not found",
    });
  });

  test("answers again after an edit", () => {
    open(household());
    expect(queue()).toHaveLength(2);
    session.edit("review", '{"id":"t1","reviewed":true}');
    expect(queue()).toHaveLength(1);
  });
});

describe("as web shows it", () => {
  test("mutes a payback that counts toward nothing and keeps the panel plain", () => {
    open(
      household({
        transactions: [
          row("out", { amountCents: -4000 }),
          row("back", { amountCents: 4000, date: "2030-01-11" }),
        ],
        paybackLinks: [{ id: "l", chargeId: "out", paybackId: "back", confirmed: true }],
      }),
    );
    expect(list()[0]?.amount).toEqual({ text: "+$40", tone: "muted" });
    expect(view("transaction", { id: "back" }).amount.tone).toBe("in");
  });

  test("rounds a day's rows the way the list on web does", () => {
    open(
      household({
        transactions: [row("a", { amountCents: -1050 }), row("b", { amountCents: -1050 })],
      }),
    );
    expect(list().map((r) => r.amount.text)).toEqual(["$11", "$11"]);
  });

  test("orders categories by group and name whatever the case", () => {
    open(
      household({
        categories: [
          category("01", { name: "Zoo", group: "food" }),
          category("02", { name: "apples", group: "food" }),
          category("03", { name: "Trips", group: "Travel" }),
        ],
      }),
    );
    const groups = view("categories").groups;
    expect(groups.map((g: { title: string }) => g.title)).toEqual(["food", "Travel"]);
    expect(groups[0].rows.map((r: { name: string }) => r.name)).toEqual(["apples", "Zoo"]);
  });

  test("tells two rules apart by their conditions", () => {
    const merchant = { op: "contains", value: "Market" } as const;
    open(
      household({
        rules: [
          {
            id: "r1",
            criteria: { merchant, amount: { op: "lt", cents: 2000 } },
            actions: { setCategoryId: "gone" },
          },
          {
            id: "r2",
            criteria: {
              amount: { op: "between", cents: 2000, toCents: 2550 },
              statementContains: "POS",
              accountIds: ["a1"],
            },
            actions: {},
          },
          { id: "r3", criteria: {}, actions: {} },
        ],
      }),
    );
    expect(view("rules").rows).toEqual([
      { id: "r1", summary: "contains Market and under $20", category: "Unknown" },
      {
        id: "r2",
        summary: "statement POS and $20 to $25.50 and Everyday Checking",
        category: "Unchanged",
      },
      { id: "r3", summary: "Any transaction", category: "Unchanged" },
    ]);
  });
});

describe("the demo household", () => {
  const SCREENS: [string, object][] = [
    ["overview", { period: { kind: "month", start: "2026-12-01", end: "2026-12-31" } }],
    ["transactions", { period: { kind: "year", start: "2026-01-01", end: "2026-12-31" } }],
    ["review", {}],
    ["budget", { month: "2026-12" }],
    ["schedule", {}],
    ["scheduleDraft", {}],
    ["wealth", {}],
    ["accounts", {}],
    ["categories", {}],
    ["rules", {}],
    ["periodLimits", {}],
  ];

  test.each(SCREENS)("%s has no error", (name, params) => {
    open(demoSnapshot(), DEMO_TODAY);
    expect(view(name, params).error).toBeUndefined();
  });
});

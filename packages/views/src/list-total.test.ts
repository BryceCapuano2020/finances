import type { Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { listTotalPath } from "./list-total.ts";
import { queryParams } from "./transaction-filters.ts";
import { transactions } from "./transactions.ts";

const row = (id: string, amountCents: number, categoryId: string, date = "2030-03-02") => ({
  id,
  accountId: "a1",
  date,
  amountCents,
  merchant: id,
  rawDescription: id,
  categoryId,
  pending: false,
  reviewed: true,
  notes: "",
});

const category = (id: string, kind: "expense" | "income") => ({
  id,
  name: id,
  group: "Living",
  kind,
  variability: "flexible",
});

const snapshot = {
  asOf: "2030-03-20",
  accounts: [],
  categories: [category("food", "expense"), category("pay", "income")],
  transactions: [
    row("cafe", -1_840, "food"),
    row("bakery", -620, "food", "2030-03-05"),
    row("payday", 90_000, "pay"),
  ],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  schedule: [],
} as unknown as Snapshot;

type Drawn = { listTotal?: unknown; listTotalPath?: string };

const drawn = (params: Record<string, unknown>, from = snapshot) =>
  transactions({ snapshot: from, today: "2030-03-20" }, params) as Drawn;

const food = { categoryIds: ["food"] };
const spent = (text: string) => ({ label: "Spent", amount: { text, tone: null } });

describe("what a searched or filtered list adds up to", () => {
  it.each([{}, { query: {} }, { query: { reviewed: false } }])("has no line for %j", (params) => {
    const view = drawn({ ...params, demo: true });
    expect(view).not.toHaveProperty("listTotal");
    expect(view).not.toHaveProperty("listTotalPath");
  });

  it.each([
    ["day", "$24"],
    ["category", "$25"],
  ])("adds what is shown by %s, past the drawn page", (group, text) => {
    expect(drawn({ query: food, group, demo: true, limit: 1 }).listTotal).toEqual(spent(text));
  });

  it("says Received for money in", () => {
    expect(drawn({ query: { direction: "in" }, demo: true }).listTotal).toEqual({
      label: "Received",
      amount: { text: "+$900", tone: "in" },
    });
  });

  it("has no line when nothing is found", () => {
    expect(drawn({ query: { text: "nothing" }, demo: true })).not.toHaveProperty("listTotal");
  });

  it("has no line under a counted month", () => {
    const view = drawn({ query: food, counted: "2030-03", demo: true });
    expect(view).not.toHaveProperty("listTotal");
    expect(view).not.toHaveProperty("listTotalPath");
  });

  it("asks the server for every year and waits for the answer", () => {
    const view = drawn({ query: food });
    expect(view.listTotalPath).toBe("api/transactions/total?categoryId=food");
    expect(view).not.toHaveProperty("listTotal");
  });

  it("shows the answer to its own question only", () => {
    const answered = (path: string) =>
      drawn({
        query: food,
        answered: { path, total: { label: "spent", cents: 123_400 } },
      }).listTotal;
    expect(answered("api/transactions/total?categoryId=food")).toEqual(spent("$1,234"));
    expect(answered("api/transactions/total?categoryId=pay")).toBeUndefined();
  });

  it("asks for headings, cents and the rows that are leaving", () => {
    const cents = { ...snapshot, preferences: { showCents: true } } as Snapshot;
    expect(drawn({ query: food, group: "category", without: ["cafe"] }, cents).listTotalPath).toBe(
      "api/transactions/total?categoryId=food&grouped=1&cents=1&without=cafe",
    );
  });

  it("asks with every filter web sends", () => {
    const query = {
      text: " café & bar ",
      accountIds: ["a1", "a2"],
      categoryIds: ["food"],
      tagIds: ["t1"],
      merchants: ["Stall"],
      exceptAccountIds: ["a3"],
      exceptCategoryIds: ["", "pay"],
      exceptTagIds: ["t2"],
      exceptMerchants: ["Corner Shop"],
      minCents: 100,
      maxCents: 9_000,
      from: "2029-01-01",
      to: "2030-01-01",
      reviewed: true,
      direction: "out",
    } as const;
    const asked = new URLSearchParams(
      listTotalPath(query as never, { grouped: false, whole: true })?.split("?")[1],
    );
    expect([...asked].sort()).toEqual([...queryParams(query as never)].sort());
  });

  it("leaves an excepted category out of a split's part", () => {
    const parts = [
      { categoryId: "food", amountCents: -1_000 },
      { categoryId: "home", amountCents: -2_000 },
    ];
    const split = {
      ...snapshot,
      categories: [...snapshot.categories, category("home", "expense")],
      transactions: [{ ...row("market", -3_000, "food"), splits: parts }],
    } as unknown as Snapshot;
    const query = { exceptCategoryIds: ["home"] };
    expect(drawn({ query, demo: true }, split).listTotal).toEqual(spent("$10"));
  });

  it("has nothing to ask when only the review box narrows the list", () => {
    expect(listTotalPath({ reviewed: false }, { grouped: false, whole: true })).toBeNull();
  });
});

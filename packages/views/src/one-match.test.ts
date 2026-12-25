import { demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { describe, expect, test } from "vitest";
import { account } from "./account.ts";
import { categoryPage } from "./category-page.ts";
import { merchantPage } from "./merchant.ts";
import { transactions } from "./transactions.ts";

const base = demoSnapshot();
const today = base.asOf;
const accountId = base.accounts.find((a) => a.type === "credit" && !a.closedOn)?.id ?? "";
const template = base.transactions[0] as Transaction;
const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  ...template,
  id,
  accountId,
  date: today,
  amountCents: -1234,
  merchant: "Sample Stall",
  sourceMerchant: "Sample Stall",
  categoryId: "groceries",
  pending: false,
  countAsSpending: true,
  ...over,
});

const unset = ({ countAsSpending: _, ...row }: Transaction): Transaction => row;

const rows = [
  tx("waiting-a", { pending: true }),
  tx("waiting-b", { pending: true, categoryId: "restaurants" }),
  tx("posted", { categoryId: "restaurants" }),
];
const snapshot: Snapshot = {
  ...base,
  transactions: rows,
  transferPairs: [],
  paybackLinks: [],
  rules: [],
};

const opened = (view: unknown): string[] => {
  const found: string[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      const row = value as { id?: string; opens?: string; tags?: unknown };
      if (Array.isArray(row.tags)) found.push(row.opens ?? row.id ?? "");
      Object.values(value).forEach(walk);
    }
  };
  walk(view);
  return [...new Set(found)].filter(Boolean).sort();
};

describe("one charge is shown or hidden everywhere alike", () => {
  const context = { snapshot, today };

  test("on the Transactions screen, filtered or not", () => {
    expect(opened(transactions(context, {}))).toEqual(["posted", "waiting-b"]);
    expect(opened(transactions(context, { query: { categoryIds: ["restaurants"] } }))).toEqual([
      "posted",
      "waiting-b",
    ]);
  });

  test("in search", () => {
    expect(opened(transactions(context, { query: { text: "stall" } }))).toEqual([
      "posted",
      "waiting-b",
    ]);
  });

  test("on the account page", () => {
    expect(opened(account(context, { id: accountId }))).toEqual(["posted", "waiting-b"]);
    const unposted = { ...snapshot, unpostedIds: new Set(["waiting-a"]) };
    expect(opened(account({ snapshot: unposted, today }, { id: accountId }))).toEqual([
      "posted",
      "waiting-a",
    ]);
  });

  test("on the account page of a hidden account", () => {
    const feed = (id: string, more: Partial<Transaction>) => tx(`plaid:${id}`, more);
    const own = { merchant: "Other Stall", sourceMerchant: "Other Stall" };
    const hidden: Snapshot = {
      ...snapshot,
      accounts: base.accounts.map((a) =>
        a.id === accountId ? { ...a, source: "plaid", hidden: true } : a,
      ),
      transactions: [
        feed("first", { ...own, amountCents: -111, date: "2026-01-01" }),
        unset(tx("monarch:wait", { pending: true, date: "2026-02-01" })),
        tx("monarch:posted", { date: "2026-02-01" }),
        feed("posted", { date: "2026-02-01" }),
        feed("last", { ...own, amountCents: -222 }),
      ],
    };
    const context = { snapshot: hidden, today };
    const listed = opened(transactions(context, { query: { accountIds: [accountId] } }));
    expect(listed).not.toContain("monarch:wait");
    expect(opened(account(context, { id: accountId, all: true }))).toEqual(listed);
  });

  test("on the merchant page", () => {
    expect(opened(merchantPage(context, { id: "Sample Stall" }))).toEqual(["posted", "waiting-b"]);
  });

  test("on the category page", () => {
    expect(opened(categoryPage(context, { id: "restaurants" }))).toEqual(["posted", "waiting-b"]);
  });

  test("when the sums could not match a row", () => {
    const older = { before: "2000-01-01", firstDate: "2000-01-01", totals: [] };
    const alone = { ...snapshot, older: { ...older, unmatched: ["waiting-a"] } };
    expect(opened(transactions({ snapshot: alone, today }, {}))).toEqual(["posted", "waiting-a"]);
  });

  test("when a waiting row never posted", () => {
    expect(
      opened(
        transactions({ snapshot: { ...snapshot, unpostedIds: new Set(["waiting-a"]) }, today }, {}),
      ),
    ).toEqual(["posted", "waiting-a"]);
  });
});

describe("a split row under a category filter", () => {
  const split = tx("split", {
    categoryId: "restaurants",
    amountCents: -2500,
    splits: [
      { categoryId: "groceries", amountCents: -2000 },
      { categoryId: "shopping", amountCents: -500 },
    ],
  });
  const context = { snapshot: { ...snapshot, transactions: [split] }, today };
  const query = { categoryIds: ["groceries"] };

  test("is listed by the category of a part", () => {
    expect(opened(transactions(context, { query }))).toEqual(["split"]);
  });

  test("adds only that part to a counted month's headline", () => {
    const view = transactions(context, { query, counted: today.slice(0, 7) });
    expect((view as { scope: { value: string } }).scope.value).toBe("$20");
  });
});

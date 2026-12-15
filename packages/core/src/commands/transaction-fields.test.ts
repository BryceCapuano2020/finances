import { describe, expect, it } from "vitest";
import { countedIn } from "../budget/spend.ts";
import { categorize, matchesRule } from "../categorize/index.ts";
import type { Goal, RecurringStream, Transaction } from "../domain.ts";
import { goalContributions, goalProgress } from "../goals/progress.ts";
import * as kit from "../insights/testkit.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { merchantMonthly } from "../merchant/stats.ts";
import { streamKey } from "../recurring/index.ts";
import { liveStreams, streamFor } from "../recurring/live.ts";
import { bankRow, ledgerRow, memoryStore } from "../sync/testkit.ts";
import { applyBankChanges } from "./apply-bank-changes.ts";
import { backfillBankRows } from "./backfill-bank-rows.ts";
import { recategorizeTransactions } from "./recategorize-transactions.ts";
import { decide } from "./settle-items.ts";
import { updateTransactions } from "./update-transactions.ts";

const ID = "plaid:t1";

const seeded = () =>
  memoryStore({
    transactions: [ledgerRow({ id: ID, date: "2030-03-10", merchant: "SQ CORNER CAFE" })],
    goals: [{ id: "trip", name: "Trip" }],
  });

const bankChanges = (over: object) => ({
  item_id: "item1",
  rows: [bankRow({ id: ID, date: "2030-03-12", merchant: "SQ *CORNER CAFE", ...over })],
  removed: [],
  pair_ids: [],
  link_ids: [],
});

const FIELDS = [
  {
    field: "merchant",
    set: { merchant: "Corner Cafe" },
    column: "merchant",
    stored: "Corner Cafe",
    totals: "groups the row under the new name, spending total unchanged",
  },
  {
    field: "date",
    set: { date: "2030-02-27" },
    column: "date",
    stored: "2030-02-27",
    totals: "moves the row to the month of the new date",
  },
  {
    field: "countAsSpending",
    set: { countAsSpending: false },
    column: "count_as_spending",
    stored: 0,
    totals: "leaves spending, budgets and reports",
  },
  {
    field: "goalId",
    set: { goalId: "trip" },
    column: "goal_id",
    stored: "trip",
    totals: "adds to the goal's saved figure",
  },
] as const;

describe.each(FIELDS)("transaction field $field", ({ set, column, stored }) => {
  it("writes the user override, never the bank row", () => {
    const store = seeded();
    const ops = store.run(updateTransactions, { ids: [ID], set });
    expect(ops.map((o) => o.table)).toEqual(["transaction_overrides"]);
    expect(store.get("transaction_overrides", { transaction_id: ID })?.[column]).toBe(stored);
  });

  it("previews before and after, so Undo restores the old value", () => {
    const planned = updateTransactions.plan(
      [ledgerRow({ id: ID }), null, { id: "trip" }],
      { ids: [ID], set },
      "2030-04-01T00:00:00Z",
    );
    expect(planned.ok && planned.plan.preview).toContainEqual({
      entity: "transaction",
      entityId: ID,
      field: column,
      before: null,
      after: stored,
    });
  });

  it("survives a bank sync and the purchase-date redate", () => {
    const store = seeded();
    store.run(updateTransactions, { ids: [ID], set });
    store.run(applyBankChanges, bankChanges({}));
    store.run(backfillBankRows, { item_id: "item1", rows: [{ id: ID, date: "2030-03-09" }] });
    expect(store.get("transaction_overrides", { transaction_id: ID })?.[column]).toBe(stored);
  });
});

describe("transaction field totals", () => {
  const row = (over: Partial<Transaction>): Transaction => ({
    id: "t",
    accountId: "a",
    date: "2030-03-10",
    amountCents: -5_000,
    merchant: "Corner Cafe",
    rawDescription: "",
    categoryId: "dining",
    notes: "",
    pending: false,
    reviewed: false,
    ...over,
  });

  it("hide from reports drops the row from counted spending", () => {
    const rows = [row({ id: "kept" }), row({ id: "hidden", countAsSpending: false })];
    expect(countedIn(rows, "2030-03").map((t) => t.id)).toEqual(["kept"]);
  });

  it("a hand-set date counts in its own month", () => {
    expect(countedIn([row({ date: "2030-02-27" })], "2030-03")).toEqual([]);
  });

  it("a goal link adds the amount to a goal without accounts", () => {
    const goal: Goal = {
      id: "trip",
      name: "Trip",
      targetCents: 100_000,
      currentCents: 10_000,
      monthlyPlannedCents: 0,
    };
    const rows = [row({ goalId: "trip" }), row({ id: "x", goalId: "other" }), row({ id: "y" })];
    const contributed = goalContributions(rows, "trip");
    expect(contributed).toBe(5_000);
    expect(goalProgress(goal, [], "2030-03-31", contributed).savedCents).toBe(15_000);
    expect(
      goalProgress({ ...goal, accountIds: ["savings"] }, [], "2030-03-31", contributed).savedCents,
    ).toBe(0);
  });
});

describe("transaction field recurring", () => {
  it("marks the stream of the row's shown merchant and category through decide", () => {
    const key = streamKey("Corner Cafe", "dining");
    const ops = memoryStore().plan(decide, {
      recurring: { stream_key: key, decision: "confirmed" },
    });
    expect(ops).toEqual([
      {
        kind: "upsert",
        table: "recurring_decisions",
        key: { stream_key: "corner cafe|dining" },
        values: { decision: "confirmed", decided_at: "2030-04-01T00:00:00Z" },
      },
    ]);
  });
});

describe("transaction field recurring totals", () => {
  const stream: RecurringStream = {
    id: "s1",
    merchant: "Corner Gym",
    cadence: "monthly",
    amountCents: -4_000,
    accountId: null,
    categoryId: "fitness",
    lastDate: "2030-03-01",
    nextDate: "2030-04-01",
  };
  const tx = { merchant: " corner  gym", categoryId: "fitness" };

  it("finds the row's stream by shown merchant and category", () => {
    expect(streamFor([stream], tx)).toBe(stream);
    expect(streamFor([stream], { ...tx, categoryId: "dining" })).toBeUndefined();
    expect(streamFor([{ ...stream, categoryId: null }], { ...tx, categoryId: "dining" })).toEqual({
      ...stream,
      categoryId: null,
    });
  });

  it("turning recurring off drops the stream from forecasts", () => {
    expect(liveStreams([stream], "2030-03-15")).toEqual([stream]);
    expect(liveStreams([{ ...stream, rejected: true }], "2030-03-15")).toEqual([]);
  });
});

describe("a merchant rename changes only what is shown", () => {
  const renamed = kit.tx({
    id: "r1",
    merchant: "Corner Cafe",
    sourceMerchant: "SQ CORNER CAFE",
    categoryId: null,
  });
  const cafeRule = kit.rule({
    id: "u1",
    criteria: { merchant: { op: "eq", value: "SQ CORNER CAFE" } },
    actions: { setCategoryId: "dining" },
  });
  const snapshot = kit.withSnapshot({
    categories: [kit.category({ id: "dining" })],
    rules: [cafeRule],
    transactions: [renamed],
  });

  it("keeps the rule matching, so the next sync still applies it", () => {
    expect(matchesRule(cafeRule, renamed)).toBe(true);
    expect(categorize(snapshot)).toEqual([
      { ...kit.tx({ id: "r1", merchant: "SQ CORNER CAFE" }), categoryId: "dining" },
    ]);
    const store = memoryStore({
      transactions: [ledgerRow({ id: "r1", merchant: "SQ CORNER CAFE" })],
      transaction_overrides: [{ transaction_id: "r1", merchant: "Corner Cafe" }],
    });
    store.run(recategorizeTransactions, [
      { id: "r1", categoryId: "dining", merchant: "SQ CORNER CAFE" },
    ]);
    expect(store.get("transactions", { id: "r1" })).toMatchObject({
      merchant: "SQ CORNER CAFE",
      category_id: "dining",
    });
    expect(store.get("transaction_overrides", { transaction_id: "r1" })?.merchant).toBe(
      "Corner Cafe",
    );
  });

  it("does not count a rename as a rule change on every sync", () => {
    const tagged = { ...renamed, categoryId: "dining" };
    expect(categorize({ ...snapshot, transactions: [tagged] })).toEqual([]);
  });

  it("keeps the row in its stream and its merchant history", () => {
    const stream = {
      id: "s1",
      merchant: "SQ CORNER CAFE",
      cadence: "monthly" as const,
      amountCents: -1_000,
      accountId: null,
      categoryId: null,
      lastDate: null,
      nextDate: null,
    };
    expect(streamFor([stream], renamed)).toBe(stream);
    expect(sourceMerchantOf(renamed)).toBe("SQ CORNER CAFE");
    const plain = kit.tx({ id: "p1", merchant: "SQ CORNER CAFE" });
    const months = merchantMonthly([renamed, plain], "SQ CORNER CAFE", "2026-12-31");
    expect(months.at(-1)?.cents).toBe(2_000);
  });
});

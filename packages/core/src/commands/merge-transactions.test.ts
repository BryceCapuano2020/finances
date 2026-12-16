import { describe, expect, it } from "vitest";
import { bankRow, ledgerRow, memoryStore } from "../sync/testkit.ts";
import { applyBankChanges } from "./apply-bank-changes.ts";
import { mergeAccounts } from "./merge-accounts.ts";
import { mergeTransactions } from "./merge-transactions.ts";

const KEEP = "plaid:keep";
const OLD = "monarch:old";

const ledger = () =>
  memoryStore({
    transactions: [
      ledgerRow({ id: KEEP, account_id: "bank", merchant: "CORNER MARKET", notes: "" }),
      ledgerRow({ id: OLD, account_id: "old", merchant: "Corner Market", notes: "weekly" }),
      ledgerRow({ id: "other", account_id: "cash", amount_cents: 1_250 }),
    ],
    transaction_overrides: [
      {
        transaction_id: OLD,
        category_id: "groceries",
        category_override: 1,
        notes: "shop",
        reviewed: 1,
      },
    ],
    transaction_tags: [
      { transaction_id: OLD, tag_ids: ["home"] },
      { transaction_id: KEEP, tag_ids: ["bills"] },
    ],
    transfer_pairs: [{ id: "tp1", out_id: "other", in_id: OLD, confirmed: 1, dismissed: 0 }],
    payback_links: [
      { id: "pl1", charge_id: OLD, payback_id: "other", confirmed: 1, dismissed: 0 },
      { id: "pl2", charge_id: KEEP, payback_id: OLD, confirmed: 1, dismissed: 0 },
    ],
  });

const input = (over: object = {}) => ({
  pairs: [{ keep_id: KEEP, remove_id: OLD }],
  pair_ids: ["tp1"],
  link_ids: ["pl1", "pl2"],
  ...over,
});

describe("merge_transactions", () => {
  it("carries category, notes, tags, reviewed and links to the kept row", () => {
    const store = ledger();
    store.run(mergeTransactions, input());
    expect(store.get("transactions", { id: OLD })).toBeNull();
    expect(store.get("transaction_overrides", { transaction_id: KEEP })).toMatchObject({
      category_id: "groceries",
      category_override: 1,
      notes: "shop",
      reviewed: 1,
    });
    expect(store.get("transaction_tags", { transaction_id: KEEP })).toEqual({
      tag_ids: ["bills", "home"],
    });
    expect(store.get("transfer_pairs", { id: "tp1" })).toMatchObject({ in_id: KEEP });
    expect(store.get("payback_links", { id: "pl1" })).toMatchObject({ charge_id: KEEP });
    expect(store.get("payback_links", { id: "pl2" })).toBeNull();
    expect(store.get("transaction_overrides", { transaction_id: OLD })).toBeNull();
  });

  it("joins notes when both rows have them", () => {
    const store = memoryStore({
      transactions: [
        ledgerRow({ id: "a", notes: "first" }),
        ledgerRow({ id: "b", notes: "second", account_id: "old" }),
      ],
    });
    store.run(mergeTransactions, { pairs: [{ keep_id: "a", remove_id: "b" }] });
    expect(store.get("transaction_overrides", { transaction_id: "a" })).toMatchObject({
      notes: "first; second",
    });
  });

  it("keeps a clashing hand-set category by default and reports it", () => {
    const seed = {
      transactions: [ledgerRow({ id: "a" }), ledgerRow({ id: "b", account_id: "old" })],
      transaction_overrides: [
        { transaction_id: "a", category_id: "dining", category_override: 1 },
        { transaction_id: "b", category_id: "groceries", category_override: 1 },
      ],
    };
    const run = (on_conflict?: "keep" | "removed") => {
      const store = memoryStore(seed);
      const raw = {
        pairs: [{ keep_id: "a", remove_id: "b" }],
        ...(on_conflict ? { on_conflict } : {}),
      };
      const parsed = mergeTransactions.parse(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      const planned = mergeTransactions.plan(
        mergeTransactions.reads(parsed.value).map((r) => store.get(r.table, r.key)),
        parsed.value,
        "2030-04-01T00:00:00Z",
      );
      store.run(mergeTransactions, raw);
      return { store, planned };
    };
    const kept = run();
    expect(kept.store.get("transaction_overrides", { transaction_id: "a" })).toMatchObject({
      category_id: "dining",
    });
    expect(JSON.stringify(kept.planned)).toContain(
      '"conflict":{"field":"category","kept":"dining","removed":"groceries"}',
    );
    expect(
      run("removed").store.get("transaction_overrides", { transaction_id: "a" }),
    ).toMatchObject({
      category_id: "groceries",
    });
  });

  it("does not let a rule-set category beat a hand-set one", () => {
    const store = memoryStore({
      transactions: [
        ledgerRow({ id: "a", category_id: "shopping" }),
        ledgerRow({ id: "b", account_id: "old" }),
      ],
      transaction_overrides: [{ transaction_id: "b", category_id: "gifts", category_override: 1 }],
    });
    store.run(mergeTransactions, { pairs: [{ keep_id: "a", remove_id: "b" }] });
    expect(store.get("transaction_overrides", { transaction_id: "a" })).toMatchObject({
      category_id: "gifts",
      category_override: 1,
    });
  });

  it("refuses a different amount and a missing row", () => {
    const store = ledger();
    expect(() =>
      store.plan(mergeTransactions, { pairs: [{ keep_id: KEEP, remove_id: "other" }] }),
    ).toThrow("different amounts");
    expect(() =>
      store.plan(mergeTransactions, { pairs: [{ keep_id: KEEP, remove_id: "nope" }] }),
    ).toThrow("not found");
  });

  it("leaves a tombstone for a bank row, so a sync cannot bring it back", () => {
    const store = memoryStore({
      transactions: [
        ledgerRow({ id: "monarch:keep", account_id: "old" }),
        ledgerRow({ id: "plaid:t1", account_id: "bank" }),
      ],
    });
    store.run(mergeTransactions, { pairs: [{ keep_id: "monarch:keep", remove_id: "plaid:t1" }] });
    expect(store.get("removed_bank_rows", { transaction_id: "plaid:t1" })).toMatchObject({
      account_id: "bank",
    });
    store.run(applyBankChanges, {
      item_id: "i",
      rows: [bankRow({ id: "plaid:t1" })],
      removed: [],
      pair_ids: [],
      link_ids: [],
    });
    expect(store.get("transactions", { id: "plaid:t1" })).toBeNull();
  });
});

describe("merge_transactions with an imported row", () => {
  const seed = (keep: object = {}) =>
    memoryStore({
      transactions: [
        ledgerRow({
          id: "plaid:k",
          account_id: "bank",
          merchant: "CHECKCARD 1207",
          raw_description: "CHECKCARD 1207",
          ...keep,
        }),
        ledgerRow({
          id: "monarch:r",
          account_id: "old",
          merchant: "Corner Market",
          category_id: "groceries",
          reviewed: 1,
        }),
      ],
    });
  const pairs = { pairs: [{ keep_id: "plaid:k", remove_id: "monarch:r" }] };

  it("takes the removed row's plain category, merchant and reviewed", () => {
    const store = seed();
    const ops = store.run(mergeTransactions, pairs);
    expect(store.get("transactions", { id: "plaid:k" })).toMatchObject({
      category_id: "groceries",
    });
    expect(store.get("transaction_overrides", { transaction_id: "plaid:k" })).toMatchObject({
      reviewed: 1,
    });
    expect(
      store.get("transaction_overrides", { transaction_id: "plaid:k" })?.category_override,
    ).not.toBe(1);
    expect(store.get("transactions", { id: "plaid:k" })).toMatchObject({
      merchant: "Corner Market",
    });
    expect(JSON.stringify(ops)).toContain("merchant");
  });

  it("hand-sets the category on the kept row when the removed one was hand-set", () => {
    const store = memoryStore({
      transactions: [
        ledgerRow({ id: "plaid:k", account_id: "bank" }),
        ledgerRow({ id: "monarch:r", account_id: "old", category_id: "dining" }),
      ],
      transaction_overrides: [
        { transaction_id: "monarch:r", category_id: "groceries", category_override: 1 },
      ],
    });
    store.run(mergeTransactions, pairs);
    expect(store.get("transaction_overrides", { transaction_id: "plaid:k" })).toMatchObject({
      category_id: "groceries",
      category_override: 1,
    });
  });

  it("reports category and merchant as carried", () => {
    const store = seed();
    const parsed = mergeTransactions.parse(pairs);
    if (!parsed.ok) throw new Error(parsed.error);
    const planned = mergeTransactions.plan(
      mergeTransactions.reads(parsed.value).map((r) => store.get(r.table, r.key)),
      parsed.value,
      "2030-04-01T00:00:00Z",
    );
    expect(planned.ok && planned.plan.report).toEqual([
      expect.objectContaining({ carried: ["category", "merchant", "reviewed"] }),
    ]);
  });

  it("keeps a merchant that was renamed", () => {
    const store = seed({ merchant: "My Bakery" });
    store.run(mergeTransactions, pairs);
    expect(store.get("transactions", { id: "plaid:k" })).toMatchObject({ merchant: "My Bakery" });
  });

  it("replaces a plain category on the kept row when none is hand-set", () => {
    const store = seed({ category_id: "dining" });
    store.run(mergeTransactions, pairs);
    expect(store.get("transactions", { id: "plaid:k" })).toMatchObject({
      category_id: "groceries",
    });
  });
});

describe("merge_transactions flag and split", () => {
  const SPLIT = (id: string) => ({
    transaction_id: id,
    lines_json: JSON.stringify([
      { category_id: "groceries", amount_cents: -750 },
      { category_id: "dining", amount_cents: -500 },
    ]),
  });
  const pairs = { pairs: [{ keep_id: "plaid:k", remove_id: "monarch:r" }] };
  const plannedReport = (store: ReturnType<typeof memoryStore>) => {
    const parsed = mergeTransactions.parse(pairs);
    if (!parsed.ok) throw new Error(parsed.error);
    const planned = mergeTransactions.plan(
      mergeTransactions.reads(parsed.value).map((r) => store.get(r.table, r.key)),
      parsed.value,
      "2030-04-01T00:00:00Z",
    );
    return planned.ok ? JSON.stringify(planned.plan.report) : "";
  };
  const rows = () => [
    ledgerRow({ id: "plaid:k", account_id: "bank" }),
    ledgerRow({ id: "monarch:r", account_id: "old" }),
  ];

  it("clears the unmatched flag on the kept row", () => {
    const store = memoryStore({
      transactions: rows(),
      transaction_flags: [{ transaction_id: "plaid:k", reason: "unmatched" }],
    });
    store.run(mergeTransactions, pairs);
    expect(store.get("transaction_flags", { transaction_id: "plaid:k" })).toBeNull();
  });

  it("moves a split on the removed row to the kept row", () => {
    const store = memoryStore({
      transactions: rows(),
      transaction_splits: [SPLIT("monarch:r")],
    });
    const report = plannedReport(store);
    store.run(mergeTransactions, pairs);
    expect(store.get("transaction_splits", { transaction_id: "plaid:k" })).toMatchObject({
      lines_json: SPLIT("monarch:r").lines_json,
    });
    expect(store.get("transaction_splits", { transaction_id: "monarch:r" })).toBeNull();
    expect(report).toContain("split");
  });

  it("keeps the kept row's split and reports the clash", () => {
    const kept = { ...SPLIT("plaid:k"), lines_json: "[]" };
    const store = memoryStore({
      transactions: rows(),
      transaction_splits: [kept, SPLIT("monarch:r")],
    });
    const report = plannedReport(store);
    store.run(mergeTransactions, pairs);
    expect(store.get("transaction_splits", { transaction_id: "plaid:k" })).toMatchObject({
      lines_json: "[]",
    });
    expect(report).toContain('"conflict":{"field":"split","kept":"plaid:k","removed":"monarch:r"}');
  });
});

describe("merge_accounts", () => {
  it("merges pairs and moves the rest, flagging moved rows that are not older", () => {
    const store = memoryStore({
      accounts: [
        { id: "old", closed_on: "2030-01-01" },
        { id: "bank", closed_on: null },
      ],
      transactions: [
        ledgerRow({ id: "plaid:a", account_id: "bank" }),
        ledgerRow({ id: "m:a", account_id: "old" }),
        ledgerRow({ id: "m:old", account_id: "old", date: "2029-01-01" }),
        ledgerRow({ id: "m:new", account_id: "old", date: "2030-03-20" }),
      ],
    });
    store.run(mergeAccounts, {
      from_account: "old",
      into_account: "bank",
      pairs: [{ keep_id: "plaid:a", remove_id: "m:a" }],
      moved: ["m:old", "m:new"],
      flagged: ["m:new"],
      left_in_from: 0,
      tied: 0,
      pair_ids: [],
      link_ids: [],
    });
    expect(store.get("transactions", { id: "m:a" })).toBeNull();
    expect(store.get("transactions", { id: "m:old" })).toMatchObject({ account_id: "bank" });
    expect(store.get("transaction_flags", { transaction_id: "m:new" })).toMatchObject({
      reason: "unmatched",
    });
    expect(store.get("transaction_flags", { transaction_id: "m:old" })).toBeNull();
  });
});

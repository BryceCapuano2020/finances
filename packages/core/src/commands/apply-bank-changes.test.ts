import { describe, expect, it } from "vitest";
import { bankRow, ledgerRow, memoryStore } from "../sync/testkit.ts";
import { applyBankChanges } from "./apply-bank-changes.ts";

const changes = (over: object = {}) => ({
  item_id: "item1",
  rows: [],
  removed: [],
  pair_ids: [],
  link_ids: [],
  ...over,
});

const userState = {
  transactions: [
    ledgerRow({
      id: "pend1",
      pending: 1,
      merchant: "Corner Market Renamed",
      category_id: "groceries",
      notes: "split with roommate",
      reviewed: 1,
    }),
    ledgerRow({ id: "other", amount_cents: 1_250, merchant: "Roommate" }),
  ],
  transaction_overrides: [
    { transaction_id: "pend1", category_id: "groceries", category_override: 1, notes: null },
  ],
  transaction_tags: [{ transaction_id: "pend1", tag_ids: ["shared"] }],
  transfer_pairs: [{ id: "tp1", out_id: "pend1", in_id: "other", confirmed: 1, dismissed: 0 }],
  payback_links: [
    { id: "pl1", charge_id: "pend1", payback_id: "other", confirmed: 1, dismissed: 0 },
  ],
};

describe("apply_bank_changes", () => {
  it("adds a new row with insert-only defaults", () => {
    const store = memoryStore();
    store.run(applyBankChanges, changes({ rows: [bankRow({ id: "t1" })] }));
    expect(store.get("transactions", { id: "t1" })).toMatchObject({
      account_id: "plaid:acct",
      amount_cents: -1_250,
      merchant: "Corner Market",
      category_id: null,
      notes: "",
      reviewed: 0,
      pending: 0,
      provider_category: "FOOD_AND_DRINK",
    });
  });

  it("a modify keeps every user field, override and tag", () => {
    const store = memoryStore({
      transactions: [
        ledgerRow({
          id: "t1",
          merchant: "Renamed",
          category_id: "dining",
          notes: "n",
          reviewed: 1,
        }),
      ],
      transaction_overrides: [{ transaction_id: "t1", category_id: "dining", notes: "kept" }],
      transaction_tags: [{ transaction_id: "t1", tag_ids: ["trip"] }],
    });
    store.run(
      applyBankChanges,
      changes({
        rows: [
          bankRow({ id: "t1", amount_cents: -1_400, merchant: "BANK NAME", date: "2030-03-03" }),
        ],
      }),
    );
    expect(store.get("transactions", { id: "t1" })).toMatchObject({
      amount_cents: -1_400,
      date: "2030-03-03",
      merchant: "Renamed",
      category_id: "dining",
      notes: "n",
      reviewed: 1,
    });
    expect(store.get("transaction_overrides", { transaction_id: "t1" })).toMatchObject({
      notes: "kept",
    });
    expect(store.get("transaction_tags", { transaction_id: "t1" })).toEqual({ tag_ids: ["trip"] });
  });

  it("an unchanged modify plans nothing", () => {
    const store = memoryStore();
    store.run(applyBankChanges, changes({ rows: [bankRow({ id: "t1" })] }));
    expect(store.plan(applyBankChanges, changes({ rows: [bankRow({ id: "t1" })] }))).toEqual([]);
  });

  it("pending to posted carries user fields, override, tags, pair and link", () => {
    const store = memoryStore(userState);
    const input = changes({
      rows: [bankRow({ id: "post1", pending_transaction_id: "pend1", amount_cents: -1_500 })],
      removed: ["pend1"],
      pair_ids: ["tp1"],
      link_ids: ["pl1"],
    });
    store.run(applyBankChanges, input);
    expect(store.get("transactions", { id: "pend1" })).toBeNull();
    expect(store.get("transactions", { id: "post1" })).toMatchObject({
      amount_cents: -1_500,
      pending: 0,
      merchant: "Corner Market Renamed",
      category_id: "groceries",
      notes: "split with roommate",
      reviewed: 1,
    });
    expect(store.get("transaction_overrides", { transaction_id: "post1" })).toMatchObject({
      category_id: "groceries",
      category_override: 1,
    });
    expect(store.get("transaction_overrides", { transaction_id: "pend1" })).toBeNull();
    expect(store.get("transaction_tags", { transaction_id: "post1" })).toEqual({
      tag_ids: ["shared"],
    });
    expect(store.get("transaction_tags", { transaction_id: "pend1" })).toEqual({ tag_ids: [] });
    expect(store.get("transfer_pairs", { id: "tp1" })).toMatchObject({
      out_id: "post1",
      in_id: "other",
    });
    expect(store.get("payback_links", { id: "pl1" })).toMatchObject({ charge_id: "post1" });
    expect(store.plan(applyBankChanges, input)).toEqual([]);
  });

  describe("when the pending row posts under a better name", () => {
    const posted = (pending: object, override: object | null = null) => {
      const store = memoryStore({
        transactions: [
          ledgerRow({
            id: "pend1",
            pending: 1,
            merchant: "SQ *PENDING 00417",
            category_id: "shopping",
            ...pending,
          }),
        ],
        transaction_overrides: override ? [{ transaction_id: "pend1", ...override }] : [],
      });
      store.run(
        applyBankChanges,
        changes({
          rows: [bankRow({ id: "post1", pending_transaction_id: "pend1", merchant: "Sample Gym" })],
          removed: ["pend1"],
        }),
      );
      return store;
    };

    it("takes the posted name and drops the category guessed for the pending one", () => {
      expect(posted({}).get("transactions", { id: "post1" })).toMatchObject({
        merchant: "Sample Gym",
        category_id: null,
      });
    });

    it.each([
      ["the row", { reviewed: 1 }, null],
      ["its override", {}, { reviewed: 1 }],
    ])("keeps both once reviewed on %s", (_, pending, override) => {
      expect(posted(pending, override).get("transactions", { id: "post1" })).toMatchObject({
        merchant: "SQ *PENDING 00417",
        category_id: "shopping",
      });
    });

    it("keeps what the owner changed", () => {
      const store = posted({}, { category_id: "fitness", category_override: 1, merchant: "Gym" });
      expect(store.get("transaction_overrides", { transaction_id: "post1" })).toMatchObject({
        category_id: "fitness",
        merchant: "Gym",
      });
    });
  });

  it("orders inserts before moves and deletes last", () => {
    const store = memoryStore(userState);
    const ops = store.plan(
      applyBankChanges,
      changes({
        rows: [bankRow({ id: "post1", pending_transaction_id: "pend1" })],
        removed: ["pend1"],
        pair_ids: ["tp1"],
      }),
    );
    expect(ops[0]).toMatchObject({ kind: "upsert", table: "transactions" });
    expect(ops.at(-1)).toEqual({ kind: "delete", table: "transactions", key: { id: "pend1" } });
  });

  it("a remove deletes the row with its override, tags, pair and link", () => {
    const store = memoryStore(userState);
    const input = changes({ removed: ["pend1"], pair_ids: ["tp1"], link_ids: ["pl1"] });
    const ops = store.run(applyBankChanges, input);
    expect(ops.map((op) => [op.kind, op.table])).toEqual([
      ["upsert", "kept_pending_edits"],
      ["delete", "transfer_pairs"],
      ["delete", "payback_links"],
      ["delete", "transaction_overrides"],
      ["delete", "transaction_tags"],
      ["delete", "transactions"],
    ]);
    expect(store.get("transactions", { id: "other" })).not.toBeNull();
    expect(store.plan(applyBankChanges, input)).toEqual([]);
  });

  it("a remove of an unknown row plans nothing", () => {
    expect(memoryStore().plan(applyBankChanges, changes({ removed: ["gone"] }))).toEqual([]);
  });

  it("refuses a row without an id", () => {
    const parsed = applyBankChanges.parse(changes({ rows: [{ ...bankRow({ id: "" }) }] }));
    expect(parsed.ok).toBe(false);
  });
});

describe("apply_bank_changes after a removal", () => {
  const gone = { removed_bank_rows: [{ transaction_id: "t1", account_id: "plaid:acct" }] };

  it("never adds a row whose id is tombstoned", () => {
    const store = memoryStore(gone);
    store.run(applyBankChanges, changes({ rows: [bankRow({ id: "t1" }), bankRow({ id: "t2" })] }));
    expect(store.get("transactions", { id: "t1" })).toBeNull();
    expect(store.get("transactions", { id: "t2" })).not.toBeNull();
  });

  it("carries the tombstone from a pending row to the posted row", () => {
    const store = memoryStore({
      removed_bank_rows: [{ transaction_id: "plaid:pend1", account_id: "plaid:acct" }],
    });
    store.run(
      applyBankChanges,
      changes({ rows: [bankRow({ id: "plaid:post1", pending_transaction_id: "plaid:pend1" })] }),
    );
    expect(store.get("transactions", { id: "plaid:post1" })).toBeNull();
    expect(store.get("removed_bank_rows", { transaction_id: "plaid:post1" })).toMatchObject({
      account_id: "plaid:acct",
    });
  });
});

describe("apply_bank_changes after a move", () => {
  it("leaves a tombstoned row where it was put", () => {
    const store = memoryStore({
      transactions: [ledgerRow({ id: "plaid:m", account_id: "elsewhere" })],
      removed_bank_rows: [{ transaction_id: "plaid:m", account_id: "plaid:acct" }],
    });
    store.run(applyBankChanges, changes({ rows: [bankRow({ id: "plaid:m" })] }));
    expect(store.get("transactions", { id: "plaid:m" })).toMatchObject({ account_id: "elsewhere" });
  });
});

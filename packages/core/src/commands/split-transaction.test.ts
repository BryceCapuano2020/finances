import { describe, expect, it } from "vitest";
import { bankRow, ledgerRow, memoryStore } from "../sync/testkit.ts";
import { applyBankChanges } from "./apply-bank-changes.ts";
import { backfillBankRows } from "./backfill-bank-rows.ts";
import { splitTransaction } from "./split-transaction.ts";

const seeded = () =>
  memoryStore({
    accounts: [
      { id: "plaid:acct", source: "plaid" },
      { id: "cash", source: "manual" },
    ],
    categories: [{ id: "groceries" }, { id: "home" }],
    transactions: [
      ledgerRow({ id: "plaid:t1", amount_cents: -10_000 }),
      ledgerRow({ id: "m1", account_id: "cash", amount_cents: -2_000 }),
    ],
  });

const lines = [{ category_id: "groceries", amount_cents: -6_001 }, { category_id: "home" }];

const splitOf = (store: ReturnType<typeof seeded>, id: string) =>
  JSON.parse(String(store.get("transaction_splits", { transaction_id: id })?.lines_json ?? "[]"));

describe("split_transaction", () => {
  it("stores lines that sum to the amount, the remainder on the last", () => {
    const store = seeded();
    store.run(splitTransaction, { id: "plaid:t1", account: "plaid:acct", lines });
    expect(splitOf(store, "plaid:t1")).toEqual([
      { categoryId: "groceries", amountCents: -6_001 },
      { categoryId: "home", amountCents: -3_999 },
    ]);
  });

  it("previews before and after, so Undo restores the unsplit row", () => {
    const store = seeded();
    const [read] = [splitTransaction.reads({ id: "plaid:t1", account: "plaid:acct", lines: [] })];
    expect(read?.map((r) => r.table)).toEqual(["transactions", "transaction_splits", "accounts"]);
    const planned = splitTransaction.plan(
      [ledgerRow({ id: "plaid:t1", amount_cents: -10_000 }), null, { id: "plaid:acct" }, {}, {}],
      { id: "plaid:t1", account: "plaid:acct", lines },
      "now",
    );
    expect(planned.ok && planned.plan.preview).toEqual([
      {
        entity: "transaction",
        entityId: "plaid:t1",
        field: "lines_json",
        before: null,
        after: JSON.stringify([
          { categoryId: "groceries", amountCents: -6_001 },
          { categoryId: "home", amountCents: -3_999 },
        ]),
      },
    ]);
    store.run(splitTransaction, { id: "plaid:t1", account: "plaid:acct", lines });
    store.run(splitTransaction, { id: "plaid:t1", account: "plaid:acct", lines: [] });
    expect(store.get("transaction_splits", { transaction_id: "plaid:t1" })).toBeNull();
  });

  it("refuses lines that miss the amount, one line, and unknown categories", () => {
    const store = seeded();
    const run = (input: object) =>
      splitTransaction.plan(
        splitTransaction
          .reads({ id: "plaid:t1", account: "plaid:acct", ...input } as never)
          .map((r) => store.get(r.table, r.key)),
        { id: "plaid:t1", account: "plaid:acct", ...input } as never,
        "now",
      );
    expect(
      run({
        lines: [
          { category_id: "groceries", amount_cents: -6_000 },
          { category_id: "home", amount_cents: -3_000 },
        ],
      }),
    ).toMatchObject({ ok: false, code: "amount_mismatch", details: { difference_cents: 1_000 } });
    expect(run({ lines: [{ category_id: "home" }] })).toMatchObject({ code: "invalid_input" });
    expect(
      run({ lines: [{ category_id: "nope", amount_cents: -1 }, { category_id: null }] }),
    ).toMatchObject({
      code: "not_found",
    });
  });

  it("changes the amount of a manual row and refuses a bank row", () => {
    const store = seeded();
    store.run(splitTransaction, { id: "m1", account: "cash", amount_cents: -2_500 });
    expect(store.get("transactions", { id: "m1" })?.amount_cents).toBe(-2_500);
    expect(() =>
      store.run(splitTransaction, { id: "plaid:t1", account: "plaid:acct", amount_cents: -1 }),
    ).toThrow("Bank rows keep the bank's amount");
  });

  it("survives a bank sync, the redate and a pending row posting", () => {
    const store = seeded();
    store.run(splitTransaction, { id: "plaid:t1", account: "plaid:acct", lines });
    const sync = (rows: object[]) => ({
      item_id: "i1",
      rows,
      removed: [],
      pair_ids: [],
      link_ids: [],
    });
    store.run(
      applyBankChanges,
      sync([bankRow({ id: "plaid:t1", amount_cents: -10_000, date: "2030-03-05" })]),
    );
    store.run(backfillBankRows, { item_id: "i1", rows: [{ id: "plaid:t1", date: "2030-03-01" }] });
    expect(splitOf(store, "plaid:t1")).toHaveLength(2);
    store.run(
      applyBankChanges,
      sync([
        bankRow({ id: "plaid:t9", amount_cents: -10_000, pending_transaction_id: "plaid:t1" }),
      ]),
    );
    expect(splitOf(store, "plaid:t9")).toHaveLength(2);
    expect(store.get("transaction_splits", { transaction_id: "plaid:t1" })).toBeNull();
  });
});

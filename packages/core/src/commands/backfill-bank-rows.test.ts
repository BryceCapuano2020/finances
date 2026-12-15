import { describe, expect, it } from "vitest";
import { ledgerRow, memoryStore } from "../sync/testkit.ts";
import { backfillBankRows } from "./backfill-bank-rows.ts";

const seeded = () =>
  memoryStore({
    transactions: [
      ledgerRow({ id: "plaid:t1", date: "2030-03-10", notes: "mine", category_id: "dining" }),
      ledgerRow({ id: "plaid:t2", date: "2030-03-08" }),
    ],
    transaction_overrides: [{ transaction_id: "plaid:t1", category_id: "dining", notes: "mine" }],
    removed_bank_rows: [{ transaction_id: "plaid:gone", account_id: "plaid:acct" }],
  });

const input = {
  item_id: "item1",
  rows: [
    { id: "plaid:t1", date: "2030-03-08" },
    { id: "plaid:t2", date: "2030-03-08" },
    { id: "plaid:gone", date: "2030-03-01" },
    { id: "plaid:new", date: "2030-03-01" },
  ],
};

describe("backfill_bank_rows", () => {
  it("changes the date of rows whose date differs and nothing else", () => {
    const store = seeded();
    const ops = store.run(backfillBankRows, input);
    expect(ops).toEqual([
      {
        kind: "update",
        table: "transactions",
        key: { id: "plaid:t1" },
        values: expect.objectContaining({ date: "2030-03-08" }),
      },
    ]);
    expect(store.get("transactions", { id: "plaid:t1" })).toMatchObject({
      date: "2030-03-08",
      notes: "mine",
      category_id: "dining",
    });
    expect(store.get("transaction_overrides", { transaction_id: "plaid:t1" })).toMatchObject({
      notes: "mine",
    });
  });

  it("fills the detail columns and leaves user fields alone", () => {
    const store = seeded();
    const details = {
      payment_channel: "online",
      website: "market.example.test",
      location_json: '{"city":"Springfield"}',
    };
    const ops = store.run(backfillBankRows, {
      item_id: "item1",
      rows: [{ id: "plaid:t1", date: "2030-03-10", ...details }],
    });
    expect(ops).toHaveLength(1);
    expect(store.get("transactions", { id: "plaid:t1" })).toMatchObject({
      ...details,
      authorized_date: null,
      notes: "mine",
      category_id: "dining",
    });
  });

  it("never adds rows, so removed and unknown rows stay out", () => {
    const store = seeded();
    store.run(backfillBankRows, input);
    expect(store.rows("transactions").map((r) => r.id)).toEqual(["plaid:t1", "plaid:t2"]);
  });

  it("does nothing the second time", () => {
    const store = seeded();
    store.run(backfillBankRows, input);
    expect(store.run(backfillBankRows, input)).toEqual([]);
  });
});

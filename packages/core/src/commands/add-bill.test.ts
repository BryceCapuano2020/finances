import { describe, expect, it } from "vitest";
import type { RecurringStream } from "../domain.ts";
import { memoryStore } from "../sync/testkit.ts";
import { addBill } from "./add-bill.ts";

const stream: RecurringStream = {
  id: "fiber co|net",
  merchant: "Fiber Co",
  cadence: "monthly",
  amountCents: -5550,
  accountId: "a1",
  categoryId: "net",
  lastDate: "2030-03-10",
  nextDate: "2030-04-10",
};

const decision = {
  kind: "upsert",
  table: "recurring_decisions",
  key: { stream_key: "fiber co|net" },
  values: { decision: "confirmed", decided_at: "2030-04-01T00:00:00Z" },
};

describe("addBill", () => {
  it("adds the charge's stream and confirms it", () => {
    expect(memoryStore().plan(addBill, { transaction_id: "t1", stream })).toEqual([
      {
        kind: "upsert",
        table: "recurring_streams",
        key: { id: "fiber co|net" },
        values: {
          source: "detected",
          merchant: "Fiber Co",
          cadence: "monthly",
          amount_cents: -5550,
          account_id: "a1",
          category_id: "net",
          last_date: "2030-03-10",
          next_date: "2030-04-10",
        },
      },
      decision,
    ]);
  });

  it("keeps a stream that already exists and only confirms it", () => {
    const store = memoryStore({ recurring_streams: [{ id: "fiber co|net", cadence: "monthly" }] });
    expect(store.plan(addBill, { transaction_id: "t1", stream })).toEqual([decision]);
  });

  it("refuses a charge with no stream", () => {
    expect(() => memoryStore().plan(addBill, { transaction_id: "t1" })).toThrow(/expense/);
  });
});

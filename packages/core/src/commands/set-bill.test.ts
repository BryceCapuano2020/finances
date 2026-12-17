import { describe, expect, it } from "vitest";
import type { RecurringStream } from "../domain.ts";
import { memoryStore } from "../sync/testkit.ts";
import { setBill } from "./set-bill.ts";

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

const row = (id: string, source: string) => ({
  kind: "upsert",
  table: "recurring_streams",
  key: { id },
  values: {
    source,
    merchant: "Fiber Co",
    cadence: "monthly",
    amount_cents: -5550,
    account_id: "a1",
    category_id: "net",
    last_date: "2030-03-10",
    next_date: "2030-04-10",
  },
});

const decision = (key: string, value: string) => ({
  kind: "upsert",
  table: "recurring_decisions",
  key: { stream_key: key },
  values: { decision: value, decided_at: "2030-04-01T00:00:00Z" },
});

describe("setBill", () => {
  it("adds a charge's stream and confirms it", () => {
    expect(
      memoryStore().plan(setBill, { transaction_id: "t1", is_bill: true, streams: [stream] }),
    ).toEqual([row("fiber co|net", "detected"), decision("fiber co|net", "confirmed")]);
  });

  it("keeps a stream that already exists and only confirms it", () => {
    const store = memoryStore({ recurring_streams: [{ id: "fiber co|net", cadence: "monthly" }] });
    expect(store.plan(setBill, { transaction_id: "t1", is_bill: true, streams: [stream] })).toEqual(
      [decision("fiber co|net", "confirmed")],
    );
  });

  it("records an inferred bill's rejection on a row sync keeps", () => {
    const inferred = { ...stream, id: "inferred-net" };
    expect(
      memoryStore().plan(setBill, { bill_id: "net", is_bill: false, streams: [inferred] }),
    ).toEqual([row("inferred-net", "inferred"), decision("inferred-net", "rejected")]);
  });

  it("forgets an inferred bill's rejection when it is a bill again", () => {
    const store = memoryStore({
      recurring_streams: [{ id: "inferred-net" }],
      recurring_decisions: [{ stream_key: "inferred-net", decision: "rejected" }],
    });
    const inferred = { ...stream, id: "inferred-net" };
    expect(store.plan(setBill, { bill_id: "net", is_bill: true, streams: [inferred] })).toEqual([
      { kind: "delete", table: "recurring_streams", key: { id: "inferred-net" } },
      { kind: "delete", table: "recurring_decisions", key: { stream_key: "inferred-net" } },
    ]);
  });

  it("refuses when nothing names a bill", () => {
    expect(() => memoryStore().plan(setBill, { is_bill: true, streams: [] })).toThrow(/bill/);
  });
});

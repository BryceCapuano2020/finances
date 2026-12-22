import { describe, expect, it } from "vitest";
import { memoryStore } from "../sync/testkit.ts";
import { entry } from "../testkit/schedule.ts";
import { scheduleRecord } from "./schedule-row.ts";
import { setBill } from "./set-bill.ts";

const fiber = entry({ name: "Fiber Co", amountCents: -5550, anchor: "2030-04-10" });
const NOW = "2030-04-01T00:00:00Z";

const written = () => {
  const { id, ...values } = scheduleRecord(fiber, NOW);
  return { kind: "upsert", table: "schedule_entries", key: { id }, values };
};

describe("setBill", () => {
  it("writes the marked entry to the schedule", () => {
    expect(
      memoryStore().plan(setBill, { transaction_id: "t1", is_bill: true, entries: [fiber] }),
    ).toEqual([written()]);
  });

  it("refuses when nothing names a bill", () => {
    expect(() => memoryStore().plan(setBill, { bill_id: "net", is_bill: false })).toThrow(
      "no bill or recurring charge found",
    );
  });
});

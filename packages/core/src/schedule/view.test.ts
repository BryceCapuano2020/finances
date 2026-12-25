import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { entry, monthly, row } from "./testkit.ts";
import type { ScheduleEntry } from "./types.ts";
import { scheduleRead, scheduleView } from "./view.ts";

const counting = <T extends object, K extends keyof T>(item: T, key: K, read: () => void): T => {
  const value = item[key];
  return Object.defineProperty({ ...item }, key, {
    enumerable: true,
    get: () => {
      read();
      return value;
    },
  });
};

describe("scheduleView", () => {
  it("does not reread every payment and cadence for every entry", () => {
    const reads = { merchant: 0, cadence: 0 };
    const entries: ScheduleEntry[] = Array.from({ length: 40 }, (_, i) =>
      counting(
        entry({
          name: `Payee ${i}`,
          amountCents: -(1_000 + i),
          anchor: "2030-01-05",
          cadence: monthly(1 + (i % 28)),
        }),
        "cadence",
        () => reads.cadence++,
      ),
    );
    const transactions: Transaction[] = Array.from({ length: 1_000 }, (_, i) =>
      counting(
        row(addDays("2029-12-20", i % 360), -(1_000 + (i % 40)), `Payee ${i % 40}`, { id: `${i}` }),
        "merchant",
        () => reads.merchant++,
      ),
    );
    scheduleView(entries, transactions, { from: "2030-12-01", to: "2030-12-31" }, "2030-12-20");
    expect(reads.merchant).toBeLessThan(10 * transactions.length);
    expect(reads.cadence).toBeLessThan(20 * entries.length);
  });
});

describe("scheduleRead", () => {
  it("keeps the rows and edits of the screen's window when given older history", () => {
    const bill = entry({ amountCents: -9_000, anchor: "2027-06-05", cadence: monthly(5) });
    const old = row("2028-01-05", bill.amountCents, bill.name);
    const range = { from: "2029-01-01", to: "2029-03-31" };
    const read = scheduleRead([bill], [old], range, "2030-02-01", [], new Set());
    const screen = scheduleView([bill], [], range, "2030-02-01", []);
    expect([read.rows, read.edits]).toEqual([screen.rows, screen.edits]);
  });
});

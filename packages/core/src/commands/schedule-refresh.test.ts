import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { saveScheduleEntry } from "./schedule.ts";
import { scheduleRefresh } from "./schedule-refresh.ts";

const charge = (date: string, over: Partial<Transaction> = {}): Transaction => ({
  id: `t${date}${over.merchant ?? ""}`,
  accountId: "a1",
  date,
  amountCents: -1_500,
  merchant: "Streamly",
  rawDescription: "STREAMLY",
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const snapshot = (transactions: Transaction[]) =>
  ({ transactions, categories: [], accounts: [] }) as unknown as Snapshot;

const monthly = ["2030-01-08", "2030-02-08", "2030-03-08"].map((d) => charge(d));
const TODAY = "2030-03-10";

describe("scheduleRefresh", () => {
  it("saves a new suggestion and nothing the second time", () => {
    const first = scheduleRefresh(snapshot(monthly), [], TODAY);
    expect(first.save.map((e) => [e.id, e.state])).toEqual([
      ["suggested:subscription:streamly", "suggested"],
    ]);
    expect(scheduleRefresh(snapshot(monthly), first.save, TODAY)).toEqual({
      save: [],
      remove: [],
    });
  });

  it("refreshes and removes only rows still suggested", () => {
    const [found] = scheduleRefresh(snapshot(monthly), [], TODAY).save;
    if (!found) throw new Error("no suggestion");
    const stale = { ...found, id: "suggested:bill:gone", payees: ["Gone"], name: "Gone" };
    expect(scheduleRefresh(snapshot([]), [stale], TODAY)).toEqual({
      save: [],
      remove: [stale.id],
    });
    for (const state of ["confirmed", "dismissed"] as const)
      expect(scheduleRefresh(snapshot(monthly), [{ ...found, state }], TODAY)).toEqual({
        save: [],
        remove: [],
      });
  });

  it("suggests only what can be saved back", () => {
    const long = `Streamly ${"x".repeat(300)}`;
    const rows = monthly.map((t, i) => ({ ...t, merchant: `${long} ${1000 + i}` }));
    const [found] = scheduleRefresh(snapshot(rows), [], TODAY).save;
    expect(found?.name.length).toBeLessThanOrEqual(100);
    expect(found?.payees).toHaveLength(1);
    const back = { id: "x", create: false, name: found?.name, payees: found?.payees };
    expect(saveScheduleEntry.parse({ entries: [back] }).ok).toBe(true);
  });

  it("ignores rows that do not count", () => {
    const off = monthly.map((t) => ({ ...t, countAsSpending: false }));
    expect(scheduleRefresh(snapshot(off), [], TODAY).save).toEqual([]);
  });
});

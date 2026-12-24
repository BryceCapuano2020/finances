import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import { countedRows, dayShown } from "./countedList.ts";
import type { Snapshot, Transaction } from "./merchant.ts";

const tx = (id: string, over: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-12-05",
  amountCents: -1000,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const snapshot = (transactions: Transaction[]): Snapshot =>
  ({
    asOf: "2030-12-20",
    accounts: [],
    categories: [{ id: "food", name: "Food", kind: "expense", group: "food" } as Category],
    transactions,
    budget: [],
    recurring: [],
    rules: [],
    holdings: [],
  }) as Snapshot;

const watched = (target: Snapshot) => {
  const reads: string[] = [];
  const proxy = new Proxy(target, {
    get: (object, key, receiver) => {
      reads.push(String(key));
      return Reflect.get(object, key, receiver);
    },
  });
  return { proxy, reads };
};

const rows = [tx("Corner Cafe"), tx("Corner Market", { date: "2030-12-06" })];

describe("countedRows cache", () => {
  it("reuses the month the day totals already counted", () => {
    const { proxy, reads } = watched(snapshot(rows));
    dayShown(proxy, rows);
    reads.length = 0;
    expect(countedRows(proxy, "2030-12").map((t) => t.id)).toEqual([
      "Corner Cafe",
      "Corner Market",
    ]);
    expect(reads).toEqual(["transactions"]);
  });

  it("counts again for a new snapshot of the same month", () => {
    const before = snapshot(rows);
    expect(countedRows(before, "2030-12")).toHaveLength(2);
    const after = snapshot([...rows, tx("Night Market", { date: "2030-12-07" })]);
    expect(countedRows(after, "2030-12").map((t) => t.id)).toContain("Night Market");
    expect(countedRows(before, "2030-12")).toHaveLength(2);
  });
});

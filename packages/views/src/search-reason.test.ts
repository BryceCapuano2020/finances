import type { Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { transactions } from "./transactions.ts";

const row = (id: string, merchant: string, rawDescription: string, notes = "") => ({
  id,
  accountId: "a1",
  date: "2030-03-02",
  amountCents: -1_800,
  merchant,
  rawDescription,
  categoryId: "food",
  pending: false,
  reviewed: true,
  notes,
});

const snapshot = {
  asOf: "2030-03-20",
  accounts: [],
  categories: [
    { id: "food", name: "Food", group: "Living", kind: "expense", variability: "flexible" },
  ],
  transactions: [
    row("bank", "Corner Cafe", "ZELLE PAYMENT TO RILEY EXAMPLE"),
    row("noted", "Bakery", "ZELLE PAYMENT TO RILEY EXAMPLE", "lunch with Riley"),
  ],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  schedule: [],
} as unknown as Snapshot;

const found = (text: string, group = "day") => {
  const view = transactions({ snapshot, today: "2030-03-20" }, { query: { text }, group }) as {
    groups: { rows: { id: string; hit?: unknown }[] }[];
  };
  return Object.fromEntries(view.groups.flatMap((g) => g.rows).map((r) => [r.id, r.hit ?? null]));
};

describe("why a search found a row", () => {
  it.each(["day", "category"])("marks the bank's text when nothing shown matches by %s", (by) => {
    expect(found("riley", by)).toEqual({
      bank: { before: "…PAYMENT TO ", match: "RILEY", after: " EXAMPLE" },
      noted: null,
    });
  });

  it("gives no reason without a search", () => {
    expect(found("")).toEqual({ bank: null, noted: null });
  });
});

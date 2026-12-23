import { describe, expect, it } from "vitest";
import type { DuplicateRow, MergedImport } from "../sync/duplicates.ts";
import { duplicateCounts } from "./duplicates.ts";

const row = (id: string, date: string, over: Partial<DuplicateRow> = {}): DuplicateRow => ({
  id,
  account_id: "chk",
  date,
  amount_cents: -1_200,
  merchant: "Corner Cafe",
  raw_description: "CORNER CAFE",
  pending: false,
  category_id: null,
  notes: "",
  reviewed: 0,
  override: null,
  split: null,
  tags: false,
  payback: false,
  paid_back: false,
  transfer: false,
  ...over,
});

const edges = [
  row("monarch:first", "2030-01-01", { amount_cents: -1 }),
  row("plaid:first", "2030-01-01", { amount_cents: -2 }),
  row("monarch:last", "2030-03-30", { amount_cents: -3 }),
  row("plaid:last", "2030-03-30", { amount_cents: -4 }),
];

const count = (rows: DuplicateRow[], merged: MergedImport[] = []) =>
  duplicateCounts([...edges, ...rows], merged, [], new Set(), "2030-03-01").get("chk") ?? {
    sure: 0,
    likely: 0,
  };

const bank = row("plaid:a", "2030-03-10");
const copy = row("monarch:a", "2030-03-11");

describe("duplicate counts", () => {
  it("counts one sure pair for a row the bank and an import both hold", () => {
    expect(count([bank, copy])).toEqual({ sure: 1, likely: 0 });
  });

  it.each<[string, DuplicateRow[], MergedImport[]]>([
    ["two same day coffees from the bank only", [bank, row("plaid:b", "2030-03-10")], []],
    ["a pending and posted bank row", [row("plaid:p", "2030-03-09", { pending: true }), bank], []],
    [
      "a merged pair",
      [bank],
      [{ id: "monarch:a", account_id: "chk", keep_id: "plaid:a", date: "2030-03-11" }],
    ],
    [
      "a pair older than the window",
      [row("plaid:o", "2030-02-10"), row("monarch:o", "2030-02-10")],
      [],
    ],
    ["a copy in another account", [bank, { ...copy, account_id: "other" }], []],
  ])("counts nothing sure for %s", (_, rows, merged) => {
    expect(count(rows, merged).sure).toBe(0);
  });

  it("counts a hand-added look-alike as likely, never sure", () => {
    expect(count([bank, row("manual-1", "2030-03-10")])).toEqual({ sure: 0, likely: 1 });
  });
});

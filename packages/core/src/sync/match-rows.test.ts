import { describe, expect, it } from "vitest";
import { matchRows } from "./match-rows.ts";
import type { MatchableRow } from "./types.ts";

const row = (id: string, date: string, amount_cents: number, merchant = "Corner Market") =>
  ({
    id,
    date,
    amount_cents,
    merchant,
    raw_description: merchant.toUpperCase(),
    pending: false,
  }) satisfies MatchableRow;

describe("matchRows", () => {
  it("pairs exact amounts within three days that share a merchant word", () => {
    const result = matchRows(
      [row("p1", "2030-03-04", -1_250)],
      [row("m1", "2030-03-02", -1_250, "Corner Market #12")],
    );
    expect(result.sure).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
    expect(result.unmatched_plaid).toEqual([]);
    expect(result.unmatched_monarch).toEqual([]);
  });

  it("leaves rows four days apart unmatched", () => {
    const result = matchRows(
      [row("p0", "2030-03-01", -99, "Bus Line"), row("p1", "2030-03-06", -1_250)],
      [row("m1", "2030-03-02", -1_250), row("m2", "2030-03-10", -400, "Gym")],
    );
    expect(result.sure).toEqual([]);
    expect(result.unmatched_plaid).toEqual(["p1"]);
    expect(result.unmatched_monarch).toEqual(["m1", "m2"]);
  });

  it("keeps Monarch rows older than the bank's history out of unmatched", () => {
    const result = matchRows(
      [row("p1", "2030-03-10", -1_250)],
      [row("m1", "2030-01-05", -900, "Book Shop"), row("m2", "2030-03-12", -4_000, "Book Shop")],
    );
    expect(result.older_monarch).toEqual(["m1"]);
    expect(result.unmatched_monarch).toEqual(["m2"]);
  });

  it("treats every Monarch row as older when the bank sends no rows", () => {
    const result = matchRows([], [row("m1", "2030-01-05", -900)]);
    expect(result.older_monarch).toEqual(["m1"]);
    expect(result.unmatched_monarch).toEqual([]);
  });

  it("does not pair different merchants", () => {
    const result = matchRows(
      [row("p1", "2030-03-02", -1_250, "Bus Line")],
      [row("m1", "2030-03-02", -1_250, "Book Shop")],
    );
    expect(result.sure).toEqual([]);
  });

  it("offers a same-day exact amount as likely when the names differ", () => {
    const result = matchRows(
      [
        row("p1", "2030-03-02", 7_410, "Warehouse Club"),
        row("p2", "2030-03-02", 7_410, "Warehouse Club"),
      ],
      [
        row("m1", "2030-03-02", 7_410, "Sample Friend"),
        row("m2", "2030-03-02", 7_410, "Other Friend"),
      ],
    );
    expect(result.sure).toEqual([]);
    expect(result.likely).toHaveLength(2);
    expect(result.unmatched_plaid).toEqual([]);
    expect(result.unmatched_monarch).toEqual([]);
  });

  it("does not pair different names a day apart", () => {
    const result = matchRows(
      [row("p1", "2030-03-03", 7_410, "Warehouse Club")],
      [row("m1", "2030-03-02", 7_410, "Sample Friend")],
    );
    expect(result.likely).toEqual([]);
  });

  it("flags a pending tip as likely", () => {
    const pending = { ...row("m1", "2030-03-02", -2_000, "Cafe Verde"), pending: true };
    const result = matchRows([row("p1", "2030-03-03", -2_400, "Cafe Verde")], [pending]);
    expect(result.sure).toEqual([]);
    expect(result.likely).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
  });

  it("does not call a far amount likely", () => {
    const result = matchRows(
      [row("p1", "2030-03-03", -5_000, "Cafe Verde")],
      [row("m1", "2030-03-02", -2_000, "Cafe Verde")],
    );
    expect(result.likely).toEqual([]);
  });

  it("matches one to one, closest date first", () => {
    const result = matchRows(
      [row("p1", "2030-03-05", -900), row("p2", "2030-03-02", -900)],
      [row("m1", "2030-03-02", -900), row("m2", "2030-03-09", -100, "Gym")],
    );
    expect(result.sure).toEqual([{ plaid_id: "p2", monarch_id: "m1" }]);
    expect(result.unmatched_plaid).toEqual(["p1"]);
  });

  it("never uses a row twice across sure and likely", () => {
    const result = matchRows(
      [row("p1", "2030-03-02", -900), row("p2", "2030-03-02", -950)],
      [row("m1", "2030-03-02", -900)],
    );
    expect(result.sure).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
    expect(result.likely).toEqual([]);
    expect(result.unmatched_plaid).toEqual(["p2"]);
  });

  it("counts bank rows older than the oldest ledger row as history", () => {
    const result = matchRows(
      [row("p0", "2029-12-01", -300), row("p1", "2030-03-02", -900)],
      [row("m1", "2030-03-02", -900), row("m2", "2030-02-01", -100, "Gym")],
    );
    expect(result.history).toEqual(["p0"]);
    expect(result.unmatched_plaid).toEqual([]);
    expect(result.unmatched_monarch).toEqual(["m2"]);
  });

  it("counts bank rows newer than the newest ledger row as history", () => {
    const result = matchRows(
      [row("p1", "2030-03-02", -900), row("p2", "2030-03-20", -300, "Bus Line")],
      [row("m1", "2030-03-02", -900), row("m2", "2030-02-01", -100, "Gym")],
    );
    expect(result.history).toEqual(["p2"]);
    expect(result.unmatched_plaid).toEqual([]);
  });

  it("treats every bank row as history when the ledger has none", () => {
    expect(matchRows([row("p1", "2030-03-02", -900)], []).history).toEqual(["p1"]);
  });
});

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
      [row("p0", "2030-03-01", -99, "Bus Line"), row("p1", "2030-03-09", -1_250)],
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

  it("does not pair different merchants whose amounts differ", () => {
    const result = matchRows(
      [row("p1", "2030-03-02", -1_250, "Bus Line")],
      [row("m1", "2030-03-02", -1_251, "Book Shop")],
    );
    expect(result.sure).toEqual([]);
  });

  it("pairs a same-day exact amount as sure when the names differ", () => {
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
    expect(result.sure).toHaveLength(2);
    expect(result.likely).toEqual([]);
    expect(result.unmatched_plaid).toEqual([]);
    expect(result.unmatched_monarch).toEqual([]);
  });

  describe("imported charge and its bank copy (issue 949)", () => {
    it("pairs different names on the same day and the same amount as sure", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -10_000, "CPA CITATION")],
        [row("m1", "2030-12-04", -10_000, "City Parking Agency")],
      );
      expect(r.sure).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
      expect(r.likely).toEqual([]);
    });

    it("pairs different names up to 4 days apart and not 5", () => {
      const at = (day: string) =>
        matchRows(
          [row("p1", day, -10_000, "CPA CITATION")],
          [row("m1", "2030-12-04", -10_000, "City Parking Agency")],
        );
      expect(at("2030-12-08").sure).toHaveLength(1);
      expect(at("2030-12-09").sure).toEqual([]);
    });

    it("pairs a $5 cafe charge on three days of one week one to one by nearest date", () => {
      const l = ["01", "03", "05"].map((d) => row(`m${d}`, `2030-12-${d}`, -500, "Cafe"));
      const b = ["02", "04", "06"].map((d) => row(`p${d}`, `2030-12-${d}`, -500, "SQ *CF 77"));
      const r = matchRows(b, l);
      expect(r.sure.map((p) => `${p.monarch_id}:${p.plaid_id}`).sort()).toEqual([
        "m01:p02",
        "m03:p04",
        "m05:p06",
      ]);
      expect([r.unmatched_plaid, r.unmatched_monarch]).toEqual([[], []]);
    });

    it("keeps two real charges of one amount on one day as two pairs", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -900, "X1"), row("p2", "2030-12-04", -900, "X2")],
        [row("m1", "2030-12-04", -900, "Y1"), row("m2", "2030-12-04", -900, "Y2")],
      );
      expect(r.sure).toHaveLength(2);
    });

    it("leaves an imported row with no bank partner unmatched", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -900, "X1"), row("p9", "2030-12-20", -100, "Z")],
        [row("m1", "2030-12-04", -900, "Y1"), row("m2", "2030-12-10", -777, "Gym")],
      );
      expect(r.unmatched_monarch).toEqual(["m2"]);
    });

    it("keeps a bank row with no imported partner when an equal amount to the same payee came weeks earlier", () => {
      const r = matchRows(
        [row("p1", "2030-11-10", -500, "Cafe"), row("p2", "2030-12-04", -500, "Cafe")],
        [row("m1", "2030-12-04", -500, "Cafe"), row("m0", "2030-11-01", -777, "Gym")],
      );
      expect(r.sure).toEqual([{ plaid_id: "p2", monarch_id: "m1" }]);
      expect(r.likely).toEqual([]);
      expect(r.unmatched_plaid).toEqual(["p1"]);
    });

    it("pairs one imported row with one of two equal bank rows and keeps the other", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -500, "Cafe"), row("p2", "2030-12-04", -500, "Cafe")],
        [row("m1", "2030-12-04", -500, "Cafe")],
      );
      expect(r.sure).toHaveLength(1);
      expect(r.likely).toEqual([]);
      const paired = r.sure.map((p) => p.plaid_id);
      const leftover = ["p1", "p2"].filter((id) => !paired.includes(id));
      expect(r.unmatched_plaid).toEqual(leftover);
      expect(r.unmatched_plaid).toHaveLength(1);
      expect(r.unmatched_monarch).toEqual([]);
    });

    it("lets the name break a tie between equally near imported rows", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -900, "Blue Bottle")],
        [row("m1", "2030-12-03", -900, "Other Shop"), row("m2", "2030-12-05", -900, "Blue Bottle")],
      );
      expect(r.sure).toEqual([{ plaid_id: "p1", monarch_id: "m2" }]);
    });

    it("never lets the name beat a nearer date", () => {
      const r = matchRows(
        [row("p1", "2030-12-04", -900, "Blue Bottle")],
        [row("m1", "2030-12-04", -900, "Other Shop"), row("m2", "2030-12-06", -900, "Blue Bottle")],
      );
      expect(r.sure).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
    });
  });

  it("pairs different names a day apart as sure", () => {
    const result = matchRows(
      [row("p1", "2030-03-03", 7_410, "Warehouse Club")],
      [row("m1", "2030-03-02", 7_410, "Sample Friend")],
    );
    expect(result.sure).toEqual([{ plaid_id: "p1", monarch_id: "m1" }]);
  });

  it("does not pair different names six days apart", () => {
    const result = matchRows(
      [row("p1", "2030-03-08", 7_410, "Warehouse Club")],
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

  describe("same-amount charges (Definition table F)", () => {
    const ingot = [
      row("m1", "2030-05-02", -4_100, "Harbor Fuel"),
      row("m2", "2030-05-05", -4_100, "Harbor Fuel"),
    ];
    const bank = (...dates: string[]) =>
      dates.map((d, i) => row(`p${i + 1}`, d, -4_100, "Quay Pump 8"));
    const pairs = (r: ReturnType<typeof matchRows>) =>
      [...r.sure, ...r.likely].map((p) => `${p.monarch_id}:${p.plaid_id}`).sort();

    it("s1 pairs each charge with its own twin", () => {
      const r = matchRows(bank("2030-05-02", "2030-05-05"), ingot);
      expect(pairs(r)).toEqual(["m1:p1", "m2:p2"]);
    });

    it("s2 pairs posted dates without crossing", () => {
      const r = matchRows(bank("2030-05-03", "2030-05-06"), ingot);
      expect(pairs(r)).toEqual(["m1:p1", "m2:p2"]);
      expect(r.unmatched_plaid).toEqual([]);
      expect(r.unmatched_monarch).toEqual([]);
    });

    it("s3 pairs the nearer charge and leaves the other unmatched", () => {
      const r = matchRows(bank("2030-05-06"), ingot);
      expect(pairs(r)).toEqual(["m2:p1"]);
      expect(r.older_monarch).toEqual(["m1"]);
    });

    it("s4 never pairs two rows of one source", () => {
      const r = matchRows([], ingot);
      expect(r.likely).toEqual([]);
      expect(r.older_monarch).toEqual(["m1", "m2"]);
      const bankOnly = matchRows(bank("2030-05-02", "2030-05-03"), []);
      expect(bankOnly.likely).toEqual([]);
    });

    it("pairs a chain of equal charges when the bank lags by different days", () => {
      const l = [
        row("m1", "2030-05-01", -5_500, "Harbor Fuel"),
        row("m2", "2030-05-02", -5_500, "Harbor Fuel"),
      ];
      const b = [
        row("p1", "2030-05-02", -5_500, "Quay Pump 8"),
        row("p2", "2030-05-06", -5_500, "Quay Pump 9"),
      ];
      const r = matchRows(b, l);
      expect(pairs(r)).toEqual(["m1:p1", "m2:p2"]);
      expect(r.unmatched_plaid).toEqual([]);
      expect(r.unmatched_monarch).toEqual([]);
    });

    it("s5 leaves rows six days apart unmatched", () => {
      const r = matchRows(bank("2030-05-08"), [ingot[0] as ReturnType<typeof row>]);
      expect(r.likely).toEqual([]);
      expect(r.older_monarch).toEqual(["m1"]);
      expect(r.history).toEqual(["p1"]);
    });

    it("pairs a purchase with its posted twin four days later, under a different name", () => {
      const r = matchRows(
        [row("p1", "2030-03-07", -2_000, "Quay Pump 8")],
        [row("m1", "2030-03-03", -2_000, "Lantern Cafe")],
      );
      expect(pairs(r)).toEqual(["m1:p1"]);
    });

    it("pairs three identical charges in sequence instead of crossing", () => {
      const l = ["01", "02", "03"].map((d) => row(`m${d}`, `2030-03-${d}`, -550, "Blue Bottle"));
      const b = ["03", "03", "06"].map((d, i) =>
        row(`p${i}`, `2030-03-${d}`, -550, "SQ BLUE BOTTLE"),
      );
      const r = matchRows(b, l);
      expect([...r.sure, ...r.likely].map((p) => `${p.monarch_id}:${p.plaid_id}`).sort()).toEqual([
        "m01:p0",
        "m02:p1",
        "m03:p2",
      ]);
    });
  });
});

import { expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { matchRows } from "./match-rows.ts";
import { pairRows } from "./pair-rows.ts";
import type { MatchableRow } from "./types.ts";

const PURCHASES: [string, number, string, string, number][] = [
  ["2030-03-01", -550, "Blue Bottle", "SQ *BLUE BOTTLE", 2],
  ["2030-03-02", -550, "Blue Bottle", "SQ *BLUE BOTTLE", 1],
  ["2030-03-03", -550, "Blue Bottle", "SQ *BLUE BOTTLE", 3],
  ["2030-03-03", -4210, "Trader Joe's", "TRADER JOE S #552", 1],
  ["2030-03-04", -1899, "Netflix", "NETFLIX.COM", 2],
  ["2030-03-05", -6420, "Shell", "SHELL OIL 5741", 4],
  ["2030-03-06", -2375, "Chipotle", "CMG ONLINE ORDER", 3],
  ["2030-03-07", -12000, "Con Edison", "CONED PAYMENT", 5],
  ["2030-03-08", -899, "Spotify", "SPOTIFY USA", 2],
  ["2030-03-08", -3150, "Whole Foods", "WFM 10234", 4],
  ["2030-03-09", -1500, "Uber", "UBER *TRIP", 1],
  ["2030-03-10", -4599, "Amazon", "AMZN MKTP US", 5],
  ["2030-03-11", -2200, "CVS", "CVS/PHARMACY 0412", 3],
  ["2030-03-12", -1750, "Sweetgreen", "SWEETGREEN NOHO", 2],
  ["2030-03-13", -8800, "Equinox", "EQX*MEMBERSHIP", 4],
  ["2030-03-14", -600, "Joe Coffee", "JOE COFFEE CO", 1],
  ["2030-03-14", -3399, "Target", "TARGET T-1123", 5],
  ["2030-03-15", -1275, "Lyft", "LYFT *RIDE", 2],
  ["2030-03-16", -5000, "Venmo", "VENMO PAYMENT", 3],
  ["2030-03-17", -2899, "Dominos", "DOMINO'S 6612", 4],
];

const row = (id: string, date: string, amount_cents: number, merchant: string, raw = "") => ({
  id,
  date,
  amount_cents,
  merchant,
  raw_description: raw,
  pending: false,
});

const ledger: MatchableRow[] = PURCHASES.map(([date, cents, name], i) =>
  row(`monarch:${i}`, date, cents, name),
);

const bank = (byPurchase: boolean): MatchableRow[] =>
  PURCHASES.map(([date, cents, , raw, lag], i) =>
    row(`plaid:${i}`, byPurchase ? date : addDays(date, lag), cents, raw, raw),
  );

const twin = (a: string, b: string) => a.split(":")[1] === b.split(":")[1];

const counts = (rows: MatchableRow[]) => {
  const link = matchRows(rows, ledger);
  const linked = [...link.sure, ...link.likely];
  const dupes = pairRows(rows, ledger).pairs;
  const of = (c: string) => dupes.filter((p) => p.confidence === c).length;
  return {
    link: {
      sure: link.sure.length,
      likely: link.likely.length,
      unmatched: link.unmatched_plaid.length + link.history.length,
      wrong: linked.filter((p) => !twin(p.plaid_id, p.monarch_id)).length,
    },
    duplicates: {
      sure: of("sure"),
      likely: of("likely"),
      tied: of("tied"),
      unpaired: rows.length - dupes.length,
      wrong: dupes.filter((p) => !twin(p.left.id, p.right.id)).length,
    },
  };
};

it("bank rows dated by posting pair twins posted up to 4 days after purchase and leave 5 day lags unmatched", () => {
  expect(counts(bank(false))).toEqual({
    link: { sure: 17, likely: 0, unmatched: 3, wrong: 0 },
    duplicates: { sure: 12, likely: 1, tied: 0, unpaired: 7, wrong: 0 },
  });
});

it("bank rows dated by purchase pair every twin with its ledger row", () => {
  expect(counts(bank(true))).toEqual({
    link: { sure: 20, likely: 0, unmatched: 0, wrong: 0 },
    duplicates: { sure: 14, likely: 6, tied: 0, unpaired: 0, wrong: 0 },
  });
});

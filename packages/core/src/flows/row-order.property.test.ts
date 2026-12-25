import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { breakdownView } from "../budget/hero.ts";
import type { PaybackLink, Snapshot, Transaction } from "../domain.ts";
import { account, withSnapshot } from "../insights/testkit.ts";
import { CATEGORIES, holds } from "../testkit/snapshot.ts";
import { countedTransactions } from "./counted.ts";
import { listedRows } from "./listed.ts";
import { neverPostedIds } from "./never-posted.ts";
import { findTransferPairs } from "./pairs.ts";

const withoutPostedPending = (rows: Transaction[]) =>
  listedRows(withSnapshot({ transactions: rows }), rows);

const rowArb = fc.record({
  source: fc.constantFrom("plaid:", "monarch:", ""),
  accountId: fc.constantFrom("a0", "a1"),
  day: fc.constantFrom("04", "05", "06", "11"),
  split: fc.constantFrom(false, false, false, true),
  amountCents: fc.constantFrom(-1000, -1000, -2500, 1000, 2500),
  categoryId: fc.constantFrom("food", "fun", "pay", "moves", null),
  merchant: fc.constantFrom("Shop", "Shop #2"),
  pending: fc.boolean(),
  countAsSpending: fc.constantFrom(undefined, undefined, undefined, false),
});

const rowsArb = fc.array(rowArb, { minLength: 2, maxLength: 9 }).map((rows) =>
  rows.map(
    ({ source, day, countAsSpending, split, ...row }, i): Transaction => ({
      ...row,
      id: `${source}t${i}`,
      date: `2030-03-${day}`,
      sourceMerchant: "Shop",
      rawDescription: "SHOP",
      notes: "",
      reviewed: true,
      ...(countAsSpending === undefined ? {} : { countAsSpending }),
      ...(split && {
        splits: [
          { categoryId: "fun", amountCents: row.amountCents - 100 },
          { categoryId: "food", amountCents: 100 },
        ],
      }),
    }),
  ),
);

const linksArb = fc.array(fc.record({ charge: fc.nat(8), payback: fc.nat(8) }), { maxLength: 4 });

const caseArb = fc
  .record({ rows: rowsArb, links: linksArb, order: fc.array(fc.nat(), { minLength: 16 }) })
  .map(({ rows, links, order }) => {
    const paybackLinks = links.flatMap(({ charge, payback }, i): PaybackLink[] => {
      const out = rows[charge];
      const back = rows[payback];
      return out && back && out.amountCents < 0 && back.amountCents > 0
        ? [{ id: `l${i}`, chargeId: out.id, paybackId: back.id, confirmed: true }]
        : [];
    });
    const shuffled = <T>(all: T[]): T[] =>
      all
        .map((item, i) => ({ item, at: order[i % order.length] ?? 0 }))
        .sort((a, b) => a.at - b.at)
        .map(({ item }) => item);
    const snapshot = (transactions: Transaction[], linked: PaybackLink[]): Snapshot =>
      withSnapshot({
        categories: CATEGORIES,
        accounts: ["a0", "a1"].map((id) => account({ id, source: "plaid" })),
        transactions,
        paybackLinks: linked,
        asOf: "2030-03-20",
      });
    return [
      snapshot(rows, paybackLinks),
      snapshot(shuffled(rows), shuffled(paybackLinks)),
    ] as const;
  });

const lines = (rows: Transaction[]) =>
  rows.map((t) => `${t.id} ${t.categoryId} ${t.amountCents}`).sort();

const places = (snapshot: Snapshot) => ({
  counted: lines(countedTransactions(snapshot)),
  countedWithPending: lines(countedTransactions(snapshot, true)),
  listed: lines(withoutPostedPending(snapshot.transactions)),
  unposted: [...neverPostedIds(snapshot)].sort(),
  pairs: findTransferPairs(snapshot)
    .map((p) => p.id)
    .sort(),
  breakdown: breakdownView(snapshot, "2030-03-01", "2030-03-31")
    .slices.map((s) => `${s.categoryId} ${s.cents}`)
    .sort(),
});

describe("rows in any order", () => {
  it("count the same and stand in the same places", () => {
    holds(
      caseArb,
      ([a, b]) => {
        expect(places(b)).toEqual(places(a));
      },
      3000,
    );
  });
});

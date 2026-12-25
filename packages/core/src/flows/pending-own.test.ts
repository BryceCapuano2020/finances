import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { tx, withSnapshot } from "../insights/testkit.ts";
import { listedRows } from "./listed.ts";

const withoutPostedPending = (rows: Transaction[]) =>
  listedRows(withSnapshot({ transactions: rows }), rows);

const fare = (id: string, day: number, over: Partial<Transaction> = {}) =>
  tx({ id, amountCents: -275, merchant: "Metro Transit", date: `2026-12-0${day}`, ...over });
const ids = (rows: Transaction[]) => withoutPostedPending(rows).map((t) => t.id);

describe("a pending row is dropped only for its own posted row", () => {
  it("keeps today's fare when yesterday's same-priced fare has posted", () => {
    expect(ids([fare("mon", 7), fare("tue", 8, { pending: true })])).toEqual(["mon", "tue"]);
  });

  it("keeps it when the posted row is from another merchant", () => {
    const parking = fare("lot", 8, { merchant: "City Parking" });
    expect(ids([parking, fare("bus", 8, { pending: true })])).toEqual(["lot", "bus"]);
  });

  it("finds its posted row after the owner renamed the merchant", () => {
    const renamed = fare("posted", 8, { merchant: "Bus", sourceMerchant: "METRO TRANSIT" });
    expect(ids([fare("waiting", 8, { pending: true }), renamed])).toEqual(["posted"]);
  });

  it("leaves two bank feed rows alone, since sync removes the replaced pending row", () => {
    const rows = [fare("plaid:a", 8, { pending: true }), fare("plaid:b", 8)];
    expect(ids(rows)).toEqual(["plaid:a", "plaid:b"]);
  });

  it("gives a posted row to the pending row of its own day first", () => {
    const rows = [fare("mon", 7, { pending: true }), fare("tue", 8, { pending: true })];
    expect(ids([...rows, fare("posted", 8)])).toEqual(["mon", "posted"]);
  });
});

describe("any list of pending and posted rows", () => {
  const rowArb = fc.record({
    day: fc.integer({ min: 1, max: 5 }),
    merchant: fc.constantFrom("Cafe", "Metro"),
    pending: fc.boolean(),
    feed: fc.boolean(),
  });

  it("drops only a pending row that has its own posted row, never more than one each", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 10 }), (drawn) => {
        const rows = drawn.map((d, i) =>
          fare(`${d.feed ? "plaid:" : ""}${i}`, d.day, {
            merchant: d.merchant,
            pending: d.pending,
          }),
        );
        const kept = new Set(withoutPostedPending(rows).map((t) => t.id));
        const gone = rows.filter((t) => !kept.has(t.id));
        const own = (pending: Transaction, p: Transaction) =>
          !p.pending &&
          p.merchant === pending.merchant &&
          ["0", "1"].includes(String(Number(p.date.slice(-2)) - Number(pending.date.slice(-2)))) &&
          !(p.id.startsWith("plaid:") && pending.id.startsWith("plaid:"));
        for (const t of gone) {
          expect(t.pending).toBe(true);
          expect(rows.some((p) => own(t, p))).toBe(true);
        }
        for (const merchant of ["Cafe", "Metro"]) {
          const posted = rows.filter((t) => !t.pending && t.merchant === merchant);
          expect(gone.filter((t) => t.merchant === merchant).length).toBeLessThanOrEqual(
            posted.length,
          );
        }
      }),
      { seed: 20261221, numRuns: 300 },
    );
  });
});

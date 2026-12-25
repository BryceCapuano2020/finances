import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { tx, withSnapshot } from "../insights/testkit.ts";
import { listedRows } from "./listed.ts";

const withoutPostedPending = (rows: Transaction[]) =>
  listedRows(withSnapshot({ transactions: rows }), rows);

const row = (id: string, date: string, over: Partial<Transaction> = {}): Transaction =>
  tx({ id, date, amountCents: -1000, sourceMerchant: "SHOP", merchant: "Shop", ...over });

const waiting = (id: string, date: string, over: Partial<Transaction> = {}) =>
  row(id, date, { pending: true, ...over });

const left = (rows: Transaction[]) =>
  [rows, [...rows].reverse()].map((order) =>
    withoutPostedPending(order)
      .map((t) => t.id)
      .sort(),
  );

describe("the choice between equal waiting charges", () => {
  it("takes the nearest date before anything else", () => {
    const rows = [
      waiting("a", "2030-03-05"),
      waiting("b", "2030-03-04", { merchant: "Renamed" }),
      row("z", "2030-03-04", { merchant: "Renamed" }),
    ];
    expect(left(rows)).toEqual([
      ["a", "z"],
      ["a", "z"],
    ]);
  });

  it("then takes the same shown name, then the lowest id", () => {
    const rows = [
      waiting("a", "2030-03-04"),
      waiting("b", "2030-03-04", { merchant: "Renamed" }),
      waiting("c", "2030-03-04", { merchant: "Renamed" }),
      row("z", "2030-03-04", { merchant: "Renamed" }),
    ];
    expect(left(rows)).toEqual([
      ["a", "c", "z"],
      ["a", "c", "z"],
    ]);
  });

  it("leaves an excluded charge waiting when a counted one can post instead", () => {
    const rows = [
      waiting("a", "2030-03-04", { countAsSpending: false }),
      waiting("b", "2030-03-04"),
      row("z", "2030-03-04"),
    ];
    expect(left(rows)).toEqual([
      ["a", "z"],
      ["a", "z"],
    ]);
  });

  it.each([
    ["has the matching name", waiting("b", "2030-03-04", { countAsSpending: false })],
    ["is dated nearer", waiting("b", "2030-03-05", { countAsSpending: false })],
  ])("gives a counted charge the posted row before an excluded one that %s", (_, excluded) => {
    const rows = [
      waiting("a", "2030-03-04", { merchant: "Renamed" }),
      excluded,
      row("z", "2030-03-05"),
    ];
    expect(left(rows)).toEqual([
      ["b", "z"],
      ["b", "z"],
    ]);
  });

  it("leaves a feed row the only posted row it can take", () => {
    const rows = [
      waiting("hand:a", "2030-03-04"),
      waiting("plaid:b", "2030-03-04"),
      row("monarch:x", "2030-03-04"),
      row("plaid:y", "2030-03-04"),
    ];
    expect(left(rows)).toEqual([
      ["monarch:x", "plaid:y"],
      ["monarch:x", "plaid:y"],
    ]);
  });
});

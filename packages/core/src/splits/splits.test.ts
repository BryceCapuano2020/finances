import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import {
  evenSplit,
  expandSplits,
  parentId,
  settleDraftRows,
  settleLines,
  withSignOf,
} from "./index.ts";

const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: "t1",
  accountId: "a1",
  date: "2030-03-10",
  amountCents: -10_000,
  merchant: "Corner Market",
  rawDescription: "",
  categoryId: "groceries",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

describe("settleLines", () => {
  it("gives the remainder to the last line", () => {
    expect(
      settleLines(-10_000, [
        { categoryId: "groceries", amountCents: -6_001 },
        { categoryId: "home" },
      ]),
    ).toEqual({
      ok: true,
      lines: [
        { categoryId: "groceries", amountCents: -6_001 },
        { categoryId: "home", amountCents: -3_999 },
      ],
    });
  });

  it("refuses lines that do not sum to the amount", () => {
    expect(
      settleLines(-10_000, [
        { categoryId: "a", amountCents: -6_000 },
        { categoryId: "b", amountCents: -3_000 },
      ]),
    ).toEqual({ ok: false, differenceCents: 1_000 });
  });

  it("needs an amount on every line but the last", () => {
    expect(settleLines(-10_000, [{ categoryId: "a" }, { categoryId: "b" }])).toEqual({
      ok: false,
      differenceCents: null,
    });
  });
});

describe("evenSplit", () => {
  it("splits whole cents and puts the remainder last", () => {
    expect(evenSplit(-10_000, 3)).toEqual([-3_333, -3_333, -3_334]);
    expect(evenSplit(1, 2)).toEqual([0, 1]);
  });
});

describe("expandSplits", () => {
  it("turns a split row into one row per line", () => {
    const split = tx({
      splits: [
        { categoryId: "groceries", amountCents: -6_000 },
        { categoryId: "home", amountCents: -4_000 },
      ],
    });
    const rows = expandSplits([split, tx({ id: "t2" })]);
    expect(rows.map((r) => [r.id, r.splitOf, r.categoryId, r.amountCents])).toEqual([
      ["t1#0", "t1", "groceries", -6_000],
      ["t1#1", "t1", "home", -4_000],
      ["t2", undefined, "groceries", -10_000],
    ]);
    expect(rows[0]).not.toHaveProperty("splits");
  });

  it("keeps the total when the bank changes the amount, on the last line", () => {
    const split = tx({
      amountCents: -11_000,
      splits: [
        { categoryId: "groceries", amountCents: -6_000 },
        { categoryId: "home", amountCents: -4_000 },
      ],
    });
    expect(expandSplits([split]).map((r) => r.amountCents)).toEqual([-6_000, -5_000]);
  });
});

describe("parentId", () => {
  it("maps a line id back to its row", () => {
    expect(parentId("plaid:t1#2")).toBe("plaid:t1");
    expect(parentId("imp:3")).toBe("imp:3");
  });
});

describe("settleDraftRows", () => {
  it("gives the last line the remainder, signed like the row", () => {
    expect(
      settleDraftRows(-10_000, [
        { categoryId: "a", cents: 6_001 },
        { categoryId: "b", cents: null },
      ]),
    ).toEqual({
      lastCents: 3_999,
      lines: [
        { categoryId: "a", amountCents: -6_001 },
        { categoryId: "b", amountCents: -3_999 },
      ],
    });
  });

  it("refuses a bad head or a head that takes it all", () => {
    expect(
      settleDraftRows(-100, [
        { categoryId: null, cents: null },
        { categoryId: null, cents: null },
      ]).lines,
    ).toBeNull();
    expect(
      settleDraftRows(-100, [
        { categoryId: null, cents: 100 },
        { categoryId: null, cents: null },
      ]).lines,
    ).toBeNull();
  });
});

it("withSignOf follows the row", () => {
  expect(withSignOf(500, 7)).toBe(7);
  expect(withSignOf(-500, 7)).toBe(-7);
});

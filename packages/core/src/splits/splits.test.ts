import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import {
  evenSplit,
  expandSplits,
  isSplit,
  movedCopy,
  parentId,
  rescaleLines,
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
      overCents: 0,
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

describe("split rules", () => {
  const line = (amountCents: number) => ({ categoryId: null, amountCents });
  it.each([
    [
      "opposite sign",
      -2_000,
      [{ categoryId: null, amountCents: 500 }, { categoryId: null }],
      2_500,
    ],
    [
      "zero first line",
      -2_000,
      [{ categoryId: null, amountCents: 0 }, { categoryId: null }],
      2_000,
    ],
    [
      "zero last line",
      -2_000,
      [{ categoryId: null, amountCents: -2_000 }, { categoryId: null }],
      0,
    ],
    [
      "overshoot",
      -8_000,
      [{ categoryId: null, amountCents: -9_000 }, { categoryId: null }],
      -1_000,
    ],
    [
      "wrong total",
      -10_000,
      [
        { categoryId: null, amountCents: -6_000 },
        { categoryId: null, amountCents: -3_000 },
      ],
      1_000,
    ],
  ])("refuses %s with the difference", (_, amount, drafts, difference) => {
    expect(settleLines(amount, drafts)).toEqual({ ok: false, differenceCents: difference });
  });

  it("accepts a refund split with positive lines", () => {
    expect(
      settleLines(9_000, [{ categoryId: null, amountCents: 6_000 }, { categoryId: null }]),
    ).toEqual({
      ok: true,
      lines: [line(6_000), line(3_000)],
    });
  });

  it.each([
    ["halves", -10_000, -5_000, [-6_001, -3_999], [-3_000, -2_000]],
    ["grows", -1_000, -3_000, [-700, -300], [-2_100, -900]],
    ["remainder to the largest", -300, -100, [-100, -100, -100], [-34, -33, -33]],
    ["refund", 9_000, 4_500, [6_000, 3_000], [3_000, 1_500]],
    ["sign flips", -2_000, 500, [-1_500, -500], null],
    ["a line rounds to zero", -10_000, -100, [-9_990, -10], null],
    ["amount goes to zero", -2_000, 0, [-1_500, -500], null],
  ])("rescales when the amount %s", (_, oldCents, newCents, from, to) => {
    const result = rescaleLines(oldCents, newCents, from.map(line));
    expect(result?.map((l) => l.amountCents) ?? null).toEqual(to);
  });
});

describe("category skips", () => {
  it("counts only rows with lines as split", () => {
    expect(isSplit({ splits: [{ categoryId: "c1", amountCents: -1 }] })).toBe(true);
    expect(isSplit({})).toBe(false);
    expect(isSplit({ splits: [] })).toBe(false);
  });

  it("words the result of a bulk category set", () => {
    expect(movedCopy(3, 0)).toBe("Moved 3");
    expect(movedCopy(3, 1)).toBe("Moved 2, skipped 1 split transaction");
    expect(movedCopy(2, 2)).toBe("Moved 0, skipped 2 split transactions");
  });
});

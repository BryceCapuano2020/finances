import { describe, expect, it } from "vitest";
import type { Holding } from "../domain.ts";
import { formatQuantity, holdingRows } from "./holdings.ts";

const held = (
  symbol: string,
  valueCents: number,
  costBasisCents: number | null = null,
): Holding => ({
  accountId: "a",
  symbol,
  quantity: 1,
  valueCents,
  costBasisCents,
});

const shape = (rows: ReturnType<typeof holdingRows>) =>
  rows.map((r) => [r.symbol, r.valueCents, r.sharePercent, r.gainCents, r.gainRatio]);

describe("holdingRows", () => {
  it.each([
    {
      name: "the definition example",
      balance: 1_000_000,
      holdings: [held("BBB", 300_000), held("AAA", 600_000, 500_000)],
      rows: [
        ["AAA", 600_000, 60, 100_000, 0.2],
        ["BBB", 300_000, 30, null, null],
        [null, 100_000, 10, null, null],
      ],
    },
    {
      name: "stale holdings above the balance use their total and leave no cash row",
      balance: 500,
      holdings: [held("AAA", 600), held("BBB", 200)],
      rows: [
        ["AAA", 600, 75, null, null],
        ["BBB", 200, 25, null, null],
      ],
    },
    {
      name: "a zero value holding sorts last, then by symbol",
      balance: 100,
      holdings: [held("ZZZ", 0), held("AAA", 0), held("MMM", 100)],
      rows: [
        ["MMM", 100, 100, null, null],
        ["AAA", 0, 0, null, null],
        ["ZZZ", 0, 0, null, null],
      ],
    },
    {
      name: "nothing held and no balance divides nothing",
      balance: 0,
      holdings: [held("AAA", 0)],
      rows: [["AAA", 0, 0, null, null]],
    },
    {
      name: "a cost basis of zero or below gives no gain",
      balance: 200,
      holdings: [held("AAA", 100, 0), held("BBB", 100, -5)],
      rows: [
        ["AAA", 100, 50, null, null],
        ["BBB", 100, 50, null, null],
      ],
    },
    {
      name: "a loss and a flat holding",
      balance: 2_000,
      holdings: [held("AAA", 1_300, 1_400), held("BBB", 700, 700)],
      rows: [
        ["AAA", 1_300, 65, -100, -0.071],
        ["BBB", 700, 35, 0, 0],
      ],
    },
  ])("$name", ({ balance, holdings, rows }) => {
    expect(shape(holdingRows(holdings, balance))).toEqual(rows);
  });

  it("shows no holdings section for an account that holds nothing", () => {
    expect(holdingRows([], 5_000)).toEqual([]);
  });

  it("keeps the quantity and cost on a holding row and neither on the cash row", () => {
    const [row, cash] = holdingRows([{ ...held("AAA", 100, 80), quantity: 2.5 }], 150);
    expect(row).toMatchObject({ quantity: "2.5", costBasisCents: 80 });
    expect(cash).toMatchObject({ symbol: null, quantity: null, costBasisCents: null });
  });
});

it("gives no share count to a position too small to print", () => {
  const tiny = { accountId: "a", symbol: "TINY", valueCents: 100, costBasisCents: null };
  expect(holdingRows([{ ...tiny, quantity: 0.00001 }], 100)[0]?.quantity).toBeNull();
});

describe("formatQuantity", () => {
  it.each([
    [300, "300"],
    [2.5, "2.5"],
    [1.00005, "1.0001"],
    [0.123449, "0.1234"],
    [12.3, "12.3"],
    [0.00001, "0"],
  ])("%s", (quantity, text) => expect(formatQuantity(quantity)).toBe(text));
});

describe("a holding with a figure the bank did not give", () => {
  const rows = holdingRows(
    [
      { ...held("AAA", 600), valueCents: null, costBasisCents: 500 },
      { ...held("BBB", 300, 200), quantity: null },
    ],
    1000,
  );

  it("keeps the unknown value unknown, sorts it last and works out no cash", () => {
    expect(shape(rows)).toEqual([
      ["BBB", 300, 30, 100, 0.5],
      ["AAA", null, null, null, null],
    ]);
  });

  it("says the unknown quantity with a dash", () => {
    expect(rows.map((r) => r.quantity)).toEqual([null, "1"]);
  });
});

import { describe, expect, it } from "vitest";
import { cashFlowStrip } from "./strip.ts";

describe("cashFlowStrip", () => {
  const rows: [string, Parameters<typeof cashFlowStrip>[0], ReturnType<typeof cashFlowStrip>][] = [
    [
      "saved when income landed",
      { incomeCents: 320_000, spentCents: 277_300, incomeLanded: true, savingsRate: 0.133 },
      { savedCents: 42_700, incomeCents: 320_000, spentCents: 277_300, savingsRate: 0.133 },
    ],
    [
      "negative saved when spending is over income",
      { incomeCents: 100_000, spentCents: 130_000, incomeLanded: true, savingsRate: -0.3 },
      { savedCents: -30_000, incomeCents: 100_000, spentCents: 130_000, savingsRate: -0.3 },
    ],
    [
      "no saved before income lands",
      { incomeCents: 0, spentCents: 5_000, incomeLanded: false, savingsRate: null },
      { savedCents: null, incomeCents: 0, spentCents: 5_000, savingsRate: null },
    ],
  ];
  it.each(rows)("%s", (_name, input, expected) => {
    expect(cashFlowStrip(input)).toEqual(expected);
  });
});

import { describe, expect, it } from "vitest";
import { usualTotals } from "./usual-totals.ts";

const f = (spentCents: number, usualCents: number | null) => ({
  categoryId: "c",
  spentCents,
  usualCents,
  driftCents: null,
  tone: null,
});

describe("usualTotals", () => {
  it("sums spent and usual, treating no usual as zero", () => {
    expect(usualTotals([f(500, 300), f(200, null), f(100, 50)])).toEqual({
      spentCents: 800,
      usualCents: 350,
    });
  });

  it("is zero for no rows", () => {
    expect(usualTotals([])).toEqual({ spentCents: 0, usualCents: 0 });
  });
});

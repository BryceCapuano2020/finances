import { describe, expect, it } from "vitest";
import { formatCents, formatDollars, formatPercent } from "./money.ts";

describe("formatCents", () => {
  it("formats positive amounts with grouping", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
  });

  it("puts the sign before the currency symbol", () => {
    expect(formatCents(-5)).toBe("-$0.05");
  });

  it("formats zero", () => {
    expect(formatCents(0)).toBe("$0.00");
  });

  it("rejects fractional cents", () => {
    expect(() => formatCents(1.5)).toThrow(RangeError);
  });
});

describe("formatDollars", () => {
  it("rounds to whole dollars and keeps the sign", () => {
    expect(formatDollars(123456)).toBe("$1,235");
    expect(formatDollars(-150000)).toBe("-$1,500");
    expect(formatDollars(-40)).toBe("$0");
  });
});

describe("formatPercent", () => {
  it("formats a ratio", () => {
    expect(formatPercent(0.341)).toBe("34.1%");
    expect(formatPercent(-0.012, 2)).toBe("-1.20%");
  });
});

describe("edge cases", () => {
  it("never prints negative zero", () => {
    expect(formatCents(-0)).toBe("$0.00");
    expect(formatDollars(-0)).toBe("$0");
  });

  it("rejects values that are not finite", () => {
    expect(() => formatDollars(Number.NaN)).toThrow(RangeError);
  });
});

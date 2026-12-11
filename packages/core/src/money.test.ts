import { describe, expect, it } from "vitest";
import { formatCents } from "./money.ts";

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

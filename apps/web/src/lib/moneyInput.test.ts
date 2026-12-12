import { describe, expect, it } from "vitest";
import { centsToInput, dollarsToCents, signedDollarsToCents } from "./moneyInput.ts";

describe("moneyInput", () => {
  it("parses dollars to whole cents", () => {
    expect(dollarsToCents("12.34")).toBe(1234);
    expect(dollarsToCents(" 1,200 ")).toBe(120000);
    expect(dollarsToCents("$5")).toBe(500);
    expect(dollarsToCents("0.1")).toBe(10);
  });
  it("rejects junk and negatives", () => {
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("abc")).toBeNull();
    expect(dollarsToCents("-3")).toBeNull();
  });
  it("renders cents for an input", () => {
    expect(centsToInput(120000)).toBe("1200");
    expect(centsToInput(1234)).toBe("12.34");
  });
});

describe("planned amount display", () => {
  it("shows whole dollars with grouping and cents only when present", async () => {
    const { plannedLabel } = await import("./moneyInput.ts");
    expect(plannedLabel(200000)).toBe("$2,000");
    expect(plannedLabel(123456)).toBe("$1,234.56");
    expect(plannedLabel(0)).toBe("$0");
  });
});

describe("signedDollarsToCents", () => {
  it("accepts a leading minus", () => {
    expect(signedDollarsToCents("-5.50")).toBe(-550);
    expect(signedDollarsToCents("$-1,000")).toBe(-100000);
    expect(signedDollarsToCents("12")).toBe(1200);
    expect(signedDollarsToCents("-")).toBeNull();
    expect(signedDollarsToCents("")).toBeNull();
  });
});

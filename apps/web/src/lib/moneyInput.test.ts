import { describe, expect, it } from "vitest";
import { centsToInput, dollarsToCents } from "./moneyInput.ts";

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

describe("typed money formatting", () => {
  it("groups and prefixes while typing", async () => {
    const { groupMoney } = await import("./moneyInput.ts");
    expect(groupMoney("100000")).toBe("$100,000");
    expect(groupMoney("$1,0000")).toBe("$10,000");
    expect(groupMoney("69128.4")).toBe("$69,128.4");
    expect(groupMoney("12.3456")).toBe("$12.34");
    expect(groupMoney("5.")).toBe("$5.");
    expect(groupMoney(".5")).toBe("$0.5");
    expect(groupMoney("abc")).toBe("");
    expect(groupMoney("")).toBe("");
  });
});

describe("money typing", () => {
  it("accepts a trailing dot", () => {
    expect(dollarsToCents("12.")).toBe(1200);
  });
  it("keeps every typed digit", async () => {
    const { groupMoney } = await import("./moneyInput.ts");
    expect(groupMoney("1000000000")).toBe("$1,000,000,000");
  });
  it("reads grouped commas only", () => {
    expect(dollarsToCents("1,5")).toBeNull();
    expect(dollarsToCents("$1,000.005")).toBeNull();
    expect(dollarsToCents("12,345.67")).toBe(1234567);
  });
  it("places the caret after the same digits", async () => {
    const { caretFor } = await import("./moneyInput.ts");
    expect(caretFor("$15,700", 2)).toBe(3);
    expect(caretFor("$15,700", 5)).toBe(7);
    expect(caretFor("$15,700", 0)).toBe(1);
  });
});

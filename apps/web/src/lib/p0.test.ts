import { describe, expect, it } from "vitest";
import { kindLabel, variabilityLabel } from "./labels.ts";
import { parsePlanned } from "./moneyInput.ts";

describe("parsePlanned", () => {
  it("accepts plain and formatted dollars", () => {
    expect(parsePlanned("1,200")).toEqual({ ok: true, cents: 120000 });
    expect(parsePlanned("$12.50")).toEqual({ ok: true, cents: 1250 });
    expect(parsePlanned("0")).toEqual({ ok: true, cents: 0 });
  });
  it("names an amount above the goal cap", () => {
    expect(parsePlanned("10000000")).toEqual({ ok: true, cents: 1_000_000_000 });
    expect(parsePlanned("10000001")).toEqual({ ok: false, error: "Too large" });
  });
  it("rejects bad input", () => {
    expect(parsePlanned("abc")).toEqual({ ok: false, error: "Invalid" });
    expect(parsePlanned("")).toEqual({ ok: false, error: "Invalid" });
    expect(parsePlanned("-5")).toEqual({ ok: false, error: "Invalid" });
  });
});

describe("labels", () => {
  it("never shows raw enums", () => {
    expect(kindLabel("expense")).toBe("Expense");
    expect(kindLabel("income")).toBe("Income");
    expect(kindLabel("transfer")).toBe("Transfer");
    expect(variabilityLabel("fixed")).toBe("Fixed");
    expect(variabilityLabel("flexible")).toBe("Flex");
    expect(variabilityLabel("non_monthly")).toBe("Non-monthly");
    expect(variabilityLabel(null)).toBe("");
  });
});

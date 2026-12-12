import { describe, expect, it } from "vitest";
import { COMPARE_OPTIONS, parseCompare, referenceName, referencePoint } from "./compare.ts";

describe("parseCompare", () => {
  it("prefers the URL, then the stored choice, then usual", () => {
    expect(parseCompare("week", "year")).toBe("week");
    expect(parseCompare(null, "year")).toBe("year");
    expect(parseCompare("nope", "monthLastYear")).toBe("monthLastYear");
    expect(parseCompare(null, null)).toBe("usual");
    expect(parseCompare("bad", "bad")).toBe("usual");
  });
  it("skips modes whose reference is incomplete", () => {
    const available = { week: false, year: true };
    expect(parseCompare("week", "year", available)).toBe("year");
    expect(parseCompare("week", "week", available)).toBe("usual");
    expect(parseCompare("month", null, available)).toBe("month");
  });
  it("lists the five modes with usual first", () => {
    expect(COMPARE_OPTIONS.map((o) => o.value)).toEqual([
      "usual",
      "week",
      "month",
      "monthLastYear",
      "year",
    ]);
  });
});

describe("labels", () => {
  it("names the reference", () => {
    expect(referenceName("usual", { kind: "usual", period: null })).toBe("Usual");
    expect(referenceName("week", { kind: "week", period: "2030-12-02" })).toBe("Last week");
    expect(referenceName("month", { kind: "month", period: "2030-11" })).toBe("Nov");
    expect(referenceName("monthLastYear", { kind: "month", period: "2029-12" })).toBe("Dec 2029");
    expect(referenceName("year", { kind: "year", period: "2029" })).toBe("2029");
  });
  it("names the point in time", () => {
    expect(referencePoint("usual", "2030-12-11")).toBe("Dec 11");
    expect(referencePoint("week", "2030-12-11")).toBe("Wed");
    expect(referencePoint("year", "2030-12-11")).toBe("Dec");
  });
});

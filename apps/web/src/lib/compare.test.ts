import { describe, expect, it } from "vitest";
import { compareOptions, parseCompareTo, referenceName, referencePoint } from "./compare.ts";

const all = { usual: true, previous: true, lastYear: true };

describe("parseCompareTo", () => {
  it("takes a known and available choice", () => {
    expect(parseCompareTo("previous", all)).toBe("previous");
    expect(parseCompareTo("lastYear", all)).toBe("lastYear");
  });
  it("falls back to usual for unknown or unavailable choices", () => {
    expect(parseCompareTo(null, all)).toBe("usual");
    expect(parseCompareTo("month", all)).toBe("usual");
    expect(parseCompareTo("lastYear", { ...all, lastYear: false })).toBe("usual");
  });
});

describe("compareOptions", () => {
  it("offers usual, previous and last year for the period kind", () => {
    expect(compareOptions("month")).toEqual([
      { value: "usual", label: "Usual month" },
      { value: "previous", label: "Previous month" },
      { value: "lastYear", label: "Same month last year" },
    ]);
  });
  it("leaves out last year for a year", () => {
    expect(compareOptions("year").map((o) => o.value)).toEqual(["usual", "previous"]);
  });
});

describe("labels", () => {
  it("names the reference", () => {
    expect(referenceName("usual", { kind: "usual", period: null })).toBe("Usual");
    expect(referenceName("previous", { kind: "day", period: "2030-12-09" })).toBe("Yesterday");
    expect(referenceName("previous", { kind: "week", period: "2030-12-02" })).toBe("Last week");
    expect(referenceName("previous", { kind: "month", period: "2030-11-01" })).toBe("Nov");
    expect(referenceName("lastYear", { kind: "month", period: "2029-12-01" })).toBe("Dec 2029");
    expect(referenceName("lastYear", { kind: "week", period: "2029-12-03" })).toBe("Last year");
    expect(referenceName("previous", { kind: "year", period: "2029-01-01" })).toBe("2029");
  });
  it("names the point in time", () => {
    expect(referencePoint("week", "2030-12-11")).toBe("Wed");
    expect(referencePoint("year", "2030-12-11")).toBe("Dec");
  });
});

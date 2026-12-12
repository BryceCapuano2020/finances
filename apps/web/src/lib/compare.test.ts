import type { PaceComparison } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  COMPARE_OPTIONS,
  compareDates,
  parseCompare,
  referenceName,
  referencePoint,
  xLabel,
} from "./compare.ts";

const comparison = (current: number[], reference: number[]): PaceComparison => ({
  current,
  reference,
  spentCents: current.at(-1) ?? 0,
  referenceToDateCents: 0,
  referenceTotalCents: reference.at(-1) ?? 0,
  deltaCents: 0,
  xLabels: "dayOfMonth",
  referenceLabel: { kind: "usual", period: null },
  referenceComplete: true,
});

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

describe("compareDates", () => {
  it("dates a month curve by day of month and keeps the first day twice", () => {
    const { current, reference } = compareDates(
      "usual",
      "2030-12-03",
      comparison([0, 100, 200, 300], [0, 50, 100, 150, 200]),
    );
    expect(current.map((p) => p.date)).toEqual([
      "2030-12-01",
      "2030-12-01",
      "2030-12-02",
      "2030-12-03",
    ]);
    expect(current.at(-1)?.cents).toBe(300);
    expect(reference).toHaveLength(5);
  });
  it("dates a week curve from Monday", () => {
    const { current } = compareDates(
      "week",
      "2030-12-11",
      comparison([0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6, 7]),
    );
    expect(current.map((p) => p.date)).toEqual([
      "2030-12-09",
      "2030-12-09",
      "2030-12-10",
      "2030-12-11",
    ]);
  });
  it("dates a year curve by month", () => {
    const { current } = compareDates("year", "2030-03-10", comparison([0, 1, 2, 3], [0, 1, 2, 3]));
    expect(current.map((p) => p.date)).toEqual([
      "2030-01-01",
      "2030-01-01",
      "2030-02-01",
      "2030-03-01",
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
  it("formats the x axis", () => {
    expect(xLabel("weekday")("2030-12-11")).toBe("Wed");
    expect(xLabel("dayOfMonth")("2030-12-11")).toBe("Dec 11");
    expect(xLabel("month")("2030-03-01")).toBe("Mar");
  });
});

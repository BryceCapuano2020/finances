import { describe, expect, it } from "vitest";
import {
  type Availability,
  INVESTMENT_RANGES,
  investmentFrom,
  investmentNotes,
  percentLabel,
  toSeries,
} from "./investments.ts";

const all: Availability = { balances: true, flows: true, prices: true };

describe("investmentFrom", () => {
  it("steps back by range and caps ALL at the API limit", () => {
    expect(INVESTMENT_RANGES).toEqual(["1Y", "3Y", "ALL"]);
    expect(investmentFrom("1Y", "2030-12-10")).toBe("2029-12-10");
    expect(investmentFrom("3Y", "2030-12-10")).toBe("2027-12-11");
    expect(investmentFrom("ALL", "2030-12-10")).toBe("2025-12-11");
  });
});

describe("toSeries", () => {
  it("maps value points to chart points", () => {
    expect(toSeries([{ date: "2030-12-01", valueCents: 500 }])).toEqual([
      { date: "2030-12-01", cents: 500 },
    ]);
    expect(toSeries(undefined)).toEqual([]);
  });
});

describe("percentLabel", () => {
  it("signs and rounds, dashes when missing", () => {
    expect(percentLabel(0.0843)).toBe("+8.4%");
    expect(percentLabel(-0.021)).toBe("-2.1%");
    expect(percentLabel(null)).toBe("-");
  });
});

describe("investmentNotes", () => {
  it("is quiet when everything is available", () => {
    expect(investmentNotes(all)).toEqual([]);
  });
  it("explains what is missing in plain words", () => {
    expect(investmentNotes({ ...all, prices: false })).toEqual([
      "Benchmark appears after the first price sync",
    ]);
    expect(investmentNotes({ ...all, flows: false })).toEqual([
      "Contributions appear after the first investment transaction sync",
    ]);
    expect(investmentNotes({ balances: false, flows: false, prices: false })).toEqual([
      "Portfolio value appears after the first balance sync",
    ]);
  });
});

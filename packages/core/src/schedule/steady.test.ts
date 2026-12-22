import { describe, expect, it } from "vitest";
import { suggest } from "./suggest.ts";
import { row } from "./testkit.ts";

const dates = ["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((m) => `2030-${m}-12`);
const TODAY = "2030-09-15";
const found = (cents: number[]) =>
  suggest(
    cents.map((c, i) => row(dates[dates.length - cents.length + i] as string, -c, "Cloudkeep")),
    [],
    TODAY,
  );

describe("a steady biller with neither a category nor a bank code", () => {
  it.each([
    ["one small rise", [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2120]],
    ["a rise two charges old", [2000, 2000, 2000, 2000, 2400, 2400]],
    ["a small cut", [2000, 2000, 2000, 1900]],
  ])("stays strong through %s", (_, cents) => {
    expect(found(cents)).toMatchObject([{ strength: "strong" }]);
  });

  it.each([
    ["amounts that vary", [2000, 2150, 1950, 2080, 2010, 2190]],
    ["two price changes", [2000, 2000, 2000, 2100, 2100, 2200, 2200]],
  ])("is not strong with %s", (_, cents) => {
    expect(found(cents).filter((e) => e.strength === "strong")).toEqual([]);
  });
});

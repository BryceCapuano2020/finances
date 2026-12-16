import { describe, expect, it } from "vitest";
import { endTagMargin, parseRange } from "./networth.ts";

describe("endTagMargin", () => {
  it("keeps the base margin for short labels", () => {
    expect(endTagMargin(["$167,785", "$99"], 84)).toBe(84);
  });

  it("widens for longer labels so they stay inside the chart", () => {
    expect(endTagMargin(["$1,167,785"], 84)).toBeGreaterThan(8 + 10 * 8.2);
    expect(endTagMargin(["$12,345,678.00"], 96)).toBeGreaterThan(endTagMargin(["$1,167,785"], 96));
  });

  it("falls back to the base with no labels", () => {
    expect(endTagMargin([], 96)).toBe(96);
  });
});

describe("parseRange", () => {
  it("accepts known ranges", () => {
    expect(parseRange("3M")).toBe("3M");
    expect(parseRange("ALL")).toBe("ALL");
  });
  it("falls back to 1Y", () => {
    expect(parseRange("abc")).toBe("1Y");
    expect(parseRange(null)).toBe("1Y");
  });
});

import { describe, expect, it } from "vitest";
import { FIRST, nextCount, STEP } from "./useGradual.ts";

describe("nextCount", () => {
  it("grows by one chunk", () => {
    expect(nextCount(FIRST, 500)).toBe(FIRST + STEP);
  });
  it("stops at the total", () => {
    expect(nextCount(FIRST, FIRST + 1)).toBe(FIRST + 1);
    expect(nextCount(30, 30)).toBe(30);
  });
});

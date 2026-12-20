import { describe, expect, it } from "vitest";
import { isExcluded } from "./spend.ts";

describe("isExcluded", () => {
  it("is true only when the row is hidden from reports", () => {
    expect(isExcluded({ countAsSpending: false })).toBe(true);
    expect(isExcluded({ countAsSpending: true })).toBe(false);
    expect(isExcluded({})).toBe(false);
  });
});

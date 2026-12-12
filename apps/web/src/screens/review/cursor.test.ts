import { describe, expect, it } from "vitest";
import { nextCursor } from "./cursor.ts";

describe("nextCursor", () => {
  it("moves to the next open item", () => {
    expect(nextCursor([true, false, false], 0)).toBe(1);
    expect(nextCursor([false, true, false], 0)).toBe(2);
  });

  it("falls back to an earlier open item", () => {
    expect(nextCursor([false, true, true], 2)).toBe(0);
  });

  it("returns null when everything is done", () => {
    expect(nextCursor([true, true], 1)).toBeNull();
    expect(nextCursor([], 0)).toBeNull();
  });
});

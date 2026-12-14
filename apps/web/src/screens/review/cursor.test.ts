import { describe, expect, it } from "vitest";
import { nextCursor, upcoming } from "./cursor.ts";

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

describe("upcoming", () => {
  it("lists open items after the cursor, then the ones skipped before it", () => {
    expect(upcoming([false, false, false, false], 2)).toEqual([3, 0, 1]);
    expect(upcoming([false, true, false, false], 2)).toEqual([3, 0]);
  });

  it("is empty when nothing else is open", () => {
    expect(upcoming([true, false, true], 1)).toEqual([]);
  });
});

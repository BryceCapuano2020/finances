import { describe, expect, it } from "vitest";
import { nextCursor, nextUp, upcoming } from "./cursor.ts";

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

describe("nextUp", () => {
  const open = (n: number) => Array.from({ length: n }, () => false);
  const table: [string, boolean[], number, number[]][] = [
    ["four after the cursor", open(8), 1, [2, 3, 4, 5]],
    ["from the first card", open(8), 0, [1, 2, 3, 4]],
    ["fewer remain", open(4), 1, [2, 3, 0]],
    ["wraps to skipped items only after the end", open(6), 4, [5, 0, 1, 2]],
    ["skips resolved items", [false, true, false, true, false, false, false], 0, [2, 4, 5, 6]],
    ["never lists the current card", [false, false], 1, [0]],
    ["empty when nothing else is open", [true, false, true], 1, []],
    ["empty with one item", open(1), 0, []],
  ];
  it.each(table)("%s", (_, done, from, expected) => {
    expect(nextUp(done, from)).toEqual(expected);
  });

  it("first entry is where the next key goes", () => {
    const done = [false, true, false, false, true, false];
    for (let from = 0; from < done.length; from++) {
      expect(nextUp(done, from)[0]).toBe(nextCursor(done, from) ?? undefined);
    }
  });

  it("does not grow when the cursor advances without acting", () => {
    const done = open(9);
    let from = 0;
    for (let i = 0; i < 8; i++) {
      expect(nextUp(done, from)).toHaveLength(4);
      from = nextCursor(done, from) ?? from;
    }
  });
});

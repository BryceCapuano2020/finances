import { describe, expect, it } from "vitest";
import { nextCursor, nextUp, restoreCursor, upcoming } from "./cursor.ts";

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
  it("lists open items after the cursor only", () => {
    expect(upcoming([false, false, false, false], 2)).toEqual([3]);
    expect(upcoming([false, true, false, false], 1)).toEqual([2, 3]);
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
    ["fewer remain", open(4), 1, [2, 3]],
    ["does not wrap past the end", open(6), 4, [5]],
    ["empty on the last card", open(6), 5, []],
    ["skips resolved items", [false, true, false, true, false, false, false], 0, [2, 4, 5, 6]],
    ["never lists the current card", [false, false], 0, [1]],
    ["empty when nothing else is open", [true, false, true], 1, []],
    ["empty with one item", open(1), 0, []],
  ];
  it.each(table)("%s", (_, done, from, expected) => {
    expect(nextUp(done, from)).toEqual(expected);
  });

  it("first entry is where the next key goes", () => {
    const done = [false, true, false, false, true, false];
    for (let from = 0; from < done.length - 1; from++) {
      expect(nextUp(done, from)[0]).toBe(nextCursor(done, from) ?? undefined);
    }
  });

  it("returns no index before the cursor", () => {
    const done = [false, false, true, false, false];
    for (let from = 0; from < done.length; from++) {
      for (const index of nextUp(done, from)) expect(index).toBeGreaterThan(from);
    }
  });

  it("holds four while that many remain, then shrinks without wrapping", () => {
    const done = open(9);
    let from = 0;
    for (let i = 0; i < 8; i++) {
      expect(nextUp(done, from)).toHaveLength(Math.min(4, 8 - from));
      from = nextCursor(done, from) ?? from;
    }
  });
});

describe("restoreCursor", () => {
  const ids = ["a", "b", "c"];

  it("returns to the saved row by id", () => {
    expect(restoreCursor(ids, [false, false, false], { id: "c", index: 2, done: false })).toBe(2);
    expect(restoreCursor(ids, [true, true, false], { id: "a", index: 0, done: true })).toBe(0);
  });

  it("skips a row that was reviewed while away", () => {
    expect(restoreCursor(ids, [false, true, false], { id: "b", index: 1, done: false })).toBe(2);
  });

  it("moves on from the old index when the row left", () => {
    expect(restoreCursor(["a", "c"], [false, false], { id: "b", index: 1, done: false })).toBe(1);
  });

  it("starts at the first open row when nothing was saved", () => {
    expect(restoreCursor(ids, [true, false, false], null)).toBe(1);
    expect(restoreCursor(ids, [true, true, true], null)).toBeNull();
  });
});

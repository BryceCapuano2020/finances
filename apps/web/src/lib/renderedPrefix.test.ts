import { describe, expect, it } from "vitest";
import { type Entry, renderedPrefix } from "./renderedPrefix.ts";

const day = (name: string, rows: number): Entry[] =>
  Array.from({ length: rows }, (_, i) => ({
    key: `${name}-${i}`,
    row: true,
    cutAfter: i === rows - 1,
  }));

const group = (name: string, rows: number): Entry[] => [
  { key: `h-${name}`, row: false, cutAfter: false },
  ...Array.from({ length: rows }, (_, i) => ({ key: `${name}-${i}`, row: true, cutAfter: true })),
];

describe("renderedPrefix", () => {
  it("cuts at the end of the day that crosses the count", () => {
    const entries = [...day("a", 60), ...day("b", 60), ...day("c", 60)];
    expect(renderedPrefix(entries, 100, [])).toBe(120);
  });

  it("keeps a single day above the count whole", () => {
    expect(renderedPrefix(day("a", 250), 100, [])).toBe(250);
  });

  it("returns everything when fewer rows than the count", () => {
    expect(renderedPrefix(day("a", 7), 100, [])).toBe(7);
  });

  it("returns zero for an empty list", () => {
    expect(renderedPrefix([], 100, ["x"])).toBe(0);
  });

  it("stops exactly when a day ends on the count", () => {
    const entries = [...day("a", 100), ...day("b", 5)];
    expect(renderedPrefix(entries, 100, [])).toBe(100);
  });

  it("extends through the day of a keep key past the cut", () => {
    const entries = [...day("a", 100), ...day("b", 50), ...day("c", 50)];
    expect(renderedPrefix(entries, 100, ["b-3"])).toBe(150);
    expect(renderedPrefix(entries, 100, ["c-49", "b-3"])).toBe(200);
  });

  it("ignores a keep key inside the cut or unknown", () => {
    const entries = [...day("a", 100), ...day("b", 50)];
    expect(renderedPrefix(entries, 100, ["a-3", "nope", "b-1"])).toBe(150);
    expect(renderedPrefix(entries, 100, ["a-3", "nope"])).toBe(100);
  });

  it("cuts a category sequence after any row and drops a trailing heading", () => {
    const entries = [...group("x", 150), ...group("y", 10)];
    const length = renderedPrefix(entries, 100, []);
    expect(length).toBe(101);
    expect(entries[length - 1]?.key).toBe("x-99");
  });

  it("drops a heading whose rows all fall after the cut", () => {
    const entries = [...group("x", 100), ...group("y", 10)];
    expect(renderedPrefix(entries, 100, [])).toBe(101);
  });
});

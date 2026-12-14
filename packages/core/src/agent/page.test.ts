import { describe, expect, it } from "vitest";
import { AgentError } from "./errors.ts";
import { estimateTokens, MAX_PAGE_ROWS, MAX_RESULT_TOKENS, paginate, readCursor } from "./page.ts";

const rows = (count: number, size = 10) =>
  Array.from({ length: count }, (_, i) => ({ id: `r${i}`, note: "x".repeat(size) }));

describe("paginate", () => {
  it("returns every row when they fit", () => {
    expect(paginate(rows(3), { limit: 10, offset: 0, query: "q" })).toEqual({
      rows: rows(3),
      next_cursor: null,
    });
  });

  it("stops at the limit and hands back a cursor for the rest", () => {
    const first = paginate(rows(5), { limit: 2, offset: 0, query: "q" });
    expect(first.rows.map((r) => r.id)).toEqual(["r0", "r1"]);
    expect(first.next_cursor).not.toBeNull();
    expect(readCursor(first.next_cursor, "q")).toBe(2);
  });

  it("never returns more than 200 rows", () => {
    const page = paginate(rows(500), { limit: 1000, offset: 0, query: "q" });
    expect(page.rows).toHaveLength(MAX_PAGE_ROWS);
  });

  it("cuts a page that would pass the token budget", () => {
    const page = paginate(rows(200, 2_000), { limit: 200, offset: 0, query: "q" });
    expect(page.rows.length).toBeLessThan(200);
    expect(page.rows.length).toBeGreaterThan(0);
    expect(estimateTokens(page)).toBeLessThan(MAX_RESULT_TOKENS);
    expect(page.next_cursor).not.toBeNull();
  });

  it("keeps one row even when it alone is large", () => {
    expect(paginate(rows(2, 500_000), { limit: 10, offset: 0, query: "q" }).rows).toHaveLength(1);
  });

  it("continues from the offset a cursor carries", () => {
    const all = rows(7);
    const first = paginate(all, { limit: 3, offset: 0, query: "q" });
    const offset = readCursor(first.next_cursor, "q");
    const second = paginate(all.slice(offset), { limit: 3, offset, query: "q" });
    expect(second.rows.map((r) => r.id)).toEqual(["r3", "r4", "r5"]);
  });
});

describe("readCursor", () => {
  it("starts at zero with no cursor", () => {
    expect(readCursor(undefined, "q")).toBe(0);
  });

  it("refuses a cursor from another query or a garbled one", () => {
    const { next_cursor } = paginate(rows(5), { limit: 2, offset: 0, query: "a" });
    expect(() => readCursor(next_cursor, "b")).toThrow(AgentError);
    expect(() => readCursor("not-a-cursor", "a")).toThrow(AgentError);
  });
});

import { describe, expect, it } from "vitest";
import { freshRows } from "./import-statement.ts";

const line = (day: number, amount_cents = -5_000, description = "CORNER GROCER 0012") => ({
  date: `2030-11-${String(day).padStart(2, "0")}`,
  amount_cents,
  description,
});

const feed = (day: number, amount_cents = -5_000, description = "Corner Grocer") => ({
  id: `plaid:${day}:${amount_cents}`,
  ...line(day, amount_cents, description),
});

// The feed dates a charge by purchase, a statement by posting.
describe("statement lines the bank feed already brought", () => {
  it.each([0, 2, 4])("skips a line dated %i days after the feed's", (days) => {
    expect(freshRows([line(2 + days)], [feed(2)])).toEqual([]);
  });

  it("skips it whatever the two sources call it", () => {
    expect(freshRows([line(4, -5_000, "POS PURCHASE 4411")], [feed(2)])).toEqual([]);
  });

  it("adds a line further off or at another amount", () => {
    expect(freshRows([line(7)], [feed(2)])).toEqual([line(7)]);
    expect(freshRows([line(4, -5_001)], [feed(2)])).toEqual([line(4, -5_001)]);
  });

  it("pairs one to one", () => {
    expect(freshRows([line(3), line(4)], [feed(2)])).toHaveLength(1);
  });

  it("pairs as many as it can", () => {
    expect(freshRows([line(5), line(8)], [feed(3), feed(6)])).toEqual([]);
  });

  it("needs the same day for a line another statement added", () => {
    const earlier = { id: "import:1:0", ...line(2) };
    expect(freshRows([line(4)], [earlier])).toEqual([line(4)]);
    expect(freshRows([line(2)], [earlier])).toEqual([]);
  });
});

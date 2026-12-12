import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { yearStrip } from "./strip.ts";

describe("yearStrip", () => {
  const snapshot = ledger({
    transactions: [
      spend("a", "2026-01-01", 100),
      spend("b", "2026-01-02", 150000, "rent"),
      spend("c", "2026-01-03", 3000),
      spend("d", "2026-01-04", 12000),
    ],
  });
  const strip = yearStrip(snapshot, 2026, "2026-06-15");

  it("has every day of the year", () => {
    expect(strip).toHaveLength(365);
    expect(strip[0]?.date).toBe("2026-01-01");
    expect(strip.at(-1)?.date).toBe("2026-12-31");
    expect(yearStrip(snapshot, 2028, "2026-06-15")).toHaveLength(366);
  });

  it("counts all spending and shades by fixed log bands", () => {
    const shades = strip.slice(0, 5).map((d) => [d.spentCents, d.shade]);
    expect(shades).toEqual([
      [100, 1],
      [150000, 4],
      [3000, 2],
      [12000, 3],
      [0, 0],
    ]);
  });

  it("counts a pending charge in its day", () => {
    const pending = { ...spend("p", "2026-01-05", 3000), pending: true };
    const days = yearStrip(ledger({ transactions: [pending] }), 2026, "2026-06-15");
    expect(days[4]).toMatchObject({ spentCents: 3000, shade: 2 });
  });

  it("marks days after today as future", () => {
    expect(strip.find((d) => d.date === "2026-06-15")?.future).toBe(false);
    expect(strip.find((d) => d.date === "2026-06-16")?.future).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { paceFigures, paceSeries } from "./pace.ts";

describe("paceSeries", () => {
  it("starts at $0 on day 1 and puts index i on day i", () => {
    const s = paceSeries(
      { current: [0, 100, 250], average: [0, 50, 150, 300], deltaCents: 0 },
      "2030-12",
    );
    expect(s.current).toEqual([
      { date: "2030-12-01", cents: 0 },
      { date: "2030-12-01", cents: 100 },
      { date: "2030-12-02", cents: 250 },
    ]);
    expect(s.average.map((p) => p.date)).toEqual([
      "2030-12-01",
      "2030-12-01",
      "2030-12-02",
      "2030-12-03",
    ]);
  });
  it("never produces a date past the month for a full curve", () => {
    const curve = Array.from({ length: 32 }, (_, i) => i * 100);
    const s = paceSeries({ current: curve, average: curve, deltaCents: 0 }, "2030-12");
    expect(s.average.at(-1)?.date).toBe("2030-12-31");
  });
  it("is empty without data", () => {
    expect(paceSeries({ current: [], average: [], deltaCents: null }, "2030-12").average).toEqual(
      [],
    );
  });
});

describe("paceFigures", () => {
  const curve = (last: number) => [0, 100, last];
  it("is the spend with a signed chip against usual", () => {
    expect(paceFigures({ current: curve(257600), average: [], deltaCents: -67100 })).toEqual({
      spentCents: 257600,
      delta: { text: "\u2212$671", tone: "pos" },
    });
    expect(paceFigures({ current: curve(257600), average: [], deltaCents: 16800 })).toEqual({
      spentCents: 257600,
      delta: { text: "+$168", tone: "caution" },
    });
  });
  it("shows the number alone with no history or no gap", () => {
    expect(paceFigures({ current: curve(500), average: [], deltaCents: null }).delta).toBeNull();
    expect(paceFigures({ current: curve(500), average: [], deltaCents: 0 }).delta).toBeNull();
    expect(paceFigures({ current: [], average: [], deltaCents: null }).spentCents).toBe(0);
  });
});

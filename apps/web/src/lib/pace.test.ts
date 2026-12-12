import { describe, expect, it } from "vitest";
import { paceHeadline, paceSeries } from "./pace.ts";

describe("paceSeries", () => {
  it("dates each daily point inside the month", () => {
    const s = paceSeries(
      { current: [100, 250], average: [50, 150, 300], deltaCents: 0 },
      "2030-12",
    );
    expect(s.current).toEqual([
      { date: "2030-12-01", cents: 100 },
      { date: "2030-12-02", cents: 250 },
    ]);
    expect(s.average.map((p) => p.date)).toEqual(["2030-12-01", "2030-12-02", "2030-12-03"]);
  });
  it("is empty without data", () => {
    expect(paceSeries({ current: [], average: [], deltaCents: null }, "2030-12").average).toEqual(
      [],
    );
  });
});

describe("paceHeadline", () => {
  it("says under, over, on pace and unknown", () => {
    expect(paceHeadline(-23400)).toEqual({ text: "$234 under your usual pace", tone: "pos" });
    expect(paceHeadline(51000)).toEqual({ text: "$510 over your usual pace", tone: "neg" });
    expect(paceHeadline(0)).toEqual({ text: "On your usual pace", tone: "muted" });
    expect(paceHeadline(null)).toEqual({
      text: "Not enough history for a usual pace yet",
      tone: "muted",
    });
  });
});

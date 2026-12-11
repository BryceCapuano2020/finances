import type { PaperRun } from "@finances/core";
import { describe, expect, it } from "vitest";
import { latestRun, sleeveSeries } from "./sleeve.ts";

const run = (runAt: string, equityCents: number, benchmarkEquityCents: number): PaperRun => ({
  id: runAt,
  runAt,
  strategy: "s",
  llmCostCents: 100,
  model: "m",
  equityCents,
  benchmarkSymbol: "SPY",
  benchmarkEquityCents,
  proposals: [],
});

describe("sleeveSeries", () => {
  const runs = [
    run("2030-12-08T00:00:00Z", 10100, 10300),
    run("2030-12-01T00:00:00Z", 10000, 10000),
  ];
  it("indexes both lines to the first run and sorts ascending", () => {
    const s = sleeveSeries(runs);
    expect(s.dates).toEqual(["2030-12-01", "2030-12-08"]);
    expect(s.sleeve[0]).toBe(0);
    expect(s.sleeve[1]).toBeCloseTo(0.01);
    expect(s.benchmark[1]).toBeCloseTo(0.03);
    expect(s.gap).toBeCloseTo(-0.02);
    expect(s.weeks).toBe(2);
  });
  it("handles empty", () => {
    expect(sleeveSeries([]).gap).toBe(0);
  });
  it("finds the latest run", () => {
    expect(latestRun(runs)?.runAt).toBe("2030-12-08T00:00:00Z");
    expect(latestRun([])).toBeNull();
  });
});

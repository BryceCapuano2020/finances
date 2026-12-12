import { describe, expect, it } from "vitest";
import {
  areaPath,
  gridlines,
  linePath,
  makeScale,
  nearestByTime,
  timeTicks,
} from "./chartScale.ts";

const series = [
  { date: "2030-09-01", cents: 1000 },
  { date: "2030-10-01", cents: 1200 },
  { date: "2030-12-01", cents: 1100 },
  { date: "2030-12-10", cents: 1500 },
  { date: "2030-12-11", cents: 1400 },
];
const size = { width: 800, height: 200 };
const scale = makeScale(series, size);

const vertices = (path: string): [number, number][] =>
  [...path.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe("x scale by time", () => {
  it("spans the plot from first to last date", () => {
    expect(scale.x("2030-09-01")).toBe(0);
    expect(scale.x("2030-12-11")).toBe(800);
  });
  it("puts points at time-proportional positions despite irregular gaps", () => {
    const span = 101;
    expect(scale.x("2030-10-01")).toBeCloseTo((30 / span) * 800);
    expect(scale.x("2030-12-10") - scale.x("2030-12-01")).toBeCloseTo((9 / span) * 800);
    expect(scale.x("2030-12-11") - scale.x("2030-12-10")).toBeCloseTo((1 / span) * 800);
  });
  it("centers a single point", () => {
    expect(makeScale([{ date: "2030-12-01", cents: 5 }], size).x("2030-12-01")).toBe(400);
  });
});

describe("y scale from the padded domain", () => {
  it("maps higher values higher up and stays inside the plot", () => {
    for (const p of series) {
      expect(scale.y(p.cents)).toBeGreaterThan(0);
      expect(scale.y(p.cents)).toBeLessThan(200);
    }
    expect(scale.y(1500)).toBeLessThan(scale.y(1000));
  });
});

describe("one coordinate system", () => {
  it("the line path vertices are exactly the point positions", () => {
    const v = vertices(linePath(series, scale));
    expect(v.length).toBe(series.length);
    series.forEach((p, i) => {
      expect(v[i]?.[0]).toBeCloseTo(scale.x(p.date), 1);
      expect(v[i]?.[1]).toBeCloseTo(scale.y(p.cents), 1);
    });
  });
  it("the area closes along the bottom edge", () => {
    expect(areaPath(series, scale)).toMatch(/L800 200 L0 200 Z$/);
  });
  it("the area of a shorter series stops under its own last point", () => {
    const wide = makeScale(series, size);
    const partial = series.slice(0, 3);
    const lastX = wide.x(partial[2]?.date ?? "");
    expect(areaPath(partial, wide)).toMatch(new RegExp(`L${lastX.toFixed(2)} 200 L0 200 Z$`));
  });
  it("a dot placed with the same scale equals the path vertex", () => {
    const v = vertices(linePath(series, scale));
    const dot = { x: scale.x("2030-12-10"), y: scale.y(1500) };
    expect(v[3]?.[0]).toBeCloseTo(dot.x, 1);
    expect(v[3]?.[1]).toBeCloseTo(dot.y, 1);
  });
});

describe("axis ticks and gridlines", () => {
  it("ticks sit at the x of their own dates", () => {
    const ticks = timeTicks(series, scale, 5);
    expect(ticks.length).toBe(5);
    expect(ticks[0]?.date).toBe("2030-09-01");
    expect(ticks.at(-1)?.date).toBe("2030-12-11");
    for (const t of ticks) expect(t.x).toBeCloseTo(scale.x(t.date), 5);
  });
  it("tick dates are evenly spaced in time", () => {
    const ticks = timeTicks(series, scale, 3);
    expect(ticks.map((t) => t.date)).toEqual(["2030-09-01", "2030-10-22", "2030-12-11"]);
  });
  it("gridlines sit at the y of their values", () => {
    const lines = gridlines(scale, 3);
    expect(lines.length).toBe(3);
    for (const l of lines) expect(l.y).toBeCloseTo(scale.y(l.cents), 5);
    expect(lines[0]?.cents).toBeGreaterThan(lines[2]?.cents ?? 0);
  });
});

describe("nearestByTime", () => {
  it("snaps to the closest point in time, not by index", () => {
    expect(nearestByTime(series, scale, scale.x("2030-10-01") + 5)).toBe(1);
    expect(nearestByTime(series, scale, scale.x("2030-10-20"))).toBe(1);
    expect(nearestByTime(series, scale, scale.x("2030-11-20"))).toBe(2);
    expect(nearestByTime(series, scale, scale.x("2030-12-10") + 3)).toBe(3);
    expect(nearestByTime(series, scale, scale.x("2030-12-10") + 7)).toBe(4);
    expect(nearestByTime(series, scale, -50)).toBe(0);
    expect(nearestByTime(series, scale, 9999)).toBe(4);
  });
});

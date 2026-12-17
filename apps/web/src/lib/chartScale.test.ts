import { describe, expect, it } from "vitest";
import { pointsPath } from "../charts/path.ts";
import {
  axisTicks,
  fitTickCount,
  gridlines,
  makeScale,
  nearestByTime,
  project,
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

describe("zero based scales for flow charts", () => {
  it("starts the domain at $0 and puts $0 on the bottom edge", () => {
    const flow = makeScale(series, size, { zero: true });
    expect(flow.domain[0]).toBe(0);
    expect(flow.domain[1]).toBeGreaterThanOrEqual(1500);
    expect(flow.domain[1]).toBe(1500);
    const ticks = gridlines(flow).map((l) => l.cents);
    expect(ticks).toContain(0);
    expect(ticks).toContain(flow.domain[1]);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(5);
    expect(flow.y(0)).toBe(200);
    expect(flow.y(1500)).toBeGreaterThanOrEqual(0);
  });
});

describe("flow charts that dip below zero", () => {
  const dipping = [
    { date: "2030-12-01", cents: 0 },
    { date: "2030-12-05", cents: -300 },
    { date: "2030-12-10", cents: 1500 },
  ];
  const flow = makeScale(dipping, size, { zero: true });
  it("extends the domain below zero on the same round step", () => {
    expect(flow.domain[0]).toBe(-1000);
    expect(flow.domain[1]).toBe(2000);
    const ticks = gridlines(flow).map((l) => l.cents);
    expect(ticks).toEqual([2000, 1000, 0, -1000]);
  });
  it("keeps every point inside the plot", () => {
    for (const p of dipping) {
      expect(flow.y(p.cents)).toBeGreaterThanOrEqual(0);
      expect(flow.y(p.cents)).toBeLessThanOrEqual(200);
    }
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
    const v = vertices(pointsPath(project(series, scale)));
    expect(v.length).toBe(series.length);
    series.forEach((p, i) => {
      expect(v[i]?.[0]).toBeCloseTo(scale.x(p.date), 1);
      expect(v[i]?.[1]).toBeCloseTo(scale.y(p.cents), 1);
    });
  });
  it("a dot placed with the same scale equals the path vertex", () => {
    const v = vertices(pointsPath(project(series, scale)));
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
  it("gridlines sit at the y of round values inside the domain", () => {
    const lines = gridlines(scale);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const l of lines) {
      expect(l.y).toBeCloseTo(scale.y(l.cents), 5);
      expect(l.cents).toBeGreaterThanOrEqual(scale.domain[0]);
      expect(l.cents).toBeLessThanOrEqual(scale.domain[1]);
    }
    const step = (lines[0]?.cents ?? 0) - (lines[1]?.cents ?? 0);
    expect(step).toBeGreaterThan(0);
    for (const l of lines) expect(l.cents % step).toBe(0);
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

describe("axisTicks", () => {
  it("starts at the zero baseline and stays under the top", () => {
    expect(axisTicks(588_000)).toEqual([0, 200_000, 400_000]);
  });
  it("gives only the baseline for an empty chart", () => {
    expect(axisTicks(0)).toEqual([0]);
  });
});

describe("fitTickCount", () => {
  it("keeps the max on a wide plot", () => {
    expect(fitTickCount(5, 700, "Dec 2030")).toBe(5);
  });
  it("drops ticks until the labels stop colliding", () => {
    expect(fitTickCount(5, 220, "Dec 2030")).toBe(3);
    expect(fitTickCount(3, 122, "Dec 2030")).toBe(2);
  });
  it("falls back to one tick when even two do not fit", () => {
    expect(fitTickCount(3, 80, "Dec 2030")).toBe(1);
  });
});

import {
  DEMO_TODAY,
  demoSnapshot,
  gapSeries,
  monthBarFigures,
  periodOf,
  withDefaults,
} from "@finances/core";
import { describe, expect, test } from "vitest";
import { overview } from "./overview/index.ts";
import { transactions } from "./transactions.ts";

type Shown = Exclude<ReturnType<typeof ask>, undefined>;

const snapshot = demoSnapshot();
const ask = (params: Record<string, unknown> = {}) =>
  overview({ snapshot, today: DEMO_TODAY }, params) as never as {
    period: { param: string; label: string };
    headline: { label: string; value: string };
    chart: {
      mode: string;
      current: number[];
      reference: number[];
      line: number[];
      projected: number[] | null;
      low: number;
      high: number;
      xTicks: { index: number; label: string }[];
      ends: { on: string }[];
      points: { index: number; headline: { label: string; value: string } }[];
    };
    year: { avgAt: number; avgCents: number; bars: { cents: number; height: number }[] };
  };

interface Row {
  id: string;
  amount: unknown;
  net: unknown;
  tags: string[];
}
type Recent = { calendar: { recent: { rows: Row[] }[] } };
type Listed = { groups: { rows: Row[] }[] };

const extent = (v: Shown) => [...v.chart.line, ...v.chart.reference, ...(v.chart.projected ?? [])];

describe("overview for a phone", () => {
  test("takes the held period as an object", () => {
    const period = periodOf("week", DEMO_TODAY);
    expect(ask({ period }).period.param).toBe(`week:${period.start}`);
  });

  test("draws spent inside its axis, with dated ticks", () => {
    const view = ask();
    expect(view.chart.line).toEqual(view.chart.current);
    expect(view.chart.low).toBeLessThanOrEqual(Math.min(...extent(view)));
    expect(view.chart.high).toBeGreaterThanOrEqual(Math.max(...extent(view)));
    expect(view.chart.xTicks[0]).toEqual({ index: 1, label: expect.stringMatching(/\w{3} \d/) });
    expect(view.chart.ends.map((e) => e.on)).toContain("reference");
  });

  test("draws the difference when that is the saved chart", () => {
    const saved = { ...snapshot, preferences: withDefaults({ spendingChart: "difference" }) };
    const view = overview({ snapshot: saved, today: DEMO_TODAY }) as never as Shown;
    const gap = gapSeries(view.chart.current, ask().chart.reference, view.chart.projected !== null);
    expect(view.chart.mode).toBe("difference");
    expect(view.chart.line).toEqual(gap.line);
    expect(view.chart.reference).toEqual([]);
    expect(view.chart.low).toBeLessThan(0);
    expect(view.chart.high).toBeGreaterThanOrEqual(Math.max(...gap.line));
  });

  test("speaks the chart in shown dollars, one line", () => {
    const spoken = (ask().chart as unknown as { spoken: string }).spoken;
    expect(spoken).toMatch(/^Spent and .+, .+, Spent \$[\d,]+/);
    expect(spoken).not.toContain(String(ask().chart.current.at(-1)));
  });

  test("gives the headline each dragged day shows", () => {
    const view = ask();
    const today = view.chart.points.find((p) => p.index === view.chart.current.length - 1);
    expect(today?.headline).toEqual({
      label: view.headline.label,
      value: view.headline.value,
      tone: null,
    });
    expect(view.chart.points[0]?.headline.value).not.toBe(view.headline.value);
  });

  test("sizes the year bars as web does", () => {
    const { year } = ask();
    const figures = monthBarFigures({
      cents: year.bars.map((b) => b.cents),
      avgCents: year.avgCents,
      projectedCents: year.avgCents,
    });
    expect(year.bars.map((b) => b.height)).toEqual(figures.bars);
    expect(year.avgAt).toBe(figures.avg);
  });

  test("gives the transaction list's row, with Overview's amount", () => {
    const context = { snapshot, today: DEMO_TODAY };
    const mine = (overview(context) as never as Recent).calendar.recent[0]?.rows[0];
    const list = (transactions(context) as never as Listed).groups.flatMap((g) => g.rows);
    const {
      amount: _,
      net: __,
      tags: ___,
      ...same
    } = list.find((r) => r.id === mine?.id) ?? list[0]!;
    expect(mine).toMatchObject({ ...same, net: null });
  });
});

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeatCells } from "./HeatCells.tsx";
import { Baseline } from "./Marks.tsx";
import { EndLabels } from "./PaceAxes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { areaPath, pointsPath } from "./path.ts";
import { Sparkline } from "./Sparkline.tsx";

const root = join(import.meta.dirname, "..");
const chartDir = join(root, "charts");

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });

const drawsChartShapes = (source: string): boolean => {
  const withoutIcons = source.replace(/<svg[^>]*aria-hidden[\s\S]*?<\/svg>/g, "");
  return /<(path|polyline|line|rect|circle)[\s/>]/.test(withoutIcons) && /<svg/.test(source);
};

describe("chart drawing stays in the charts module", () => {
  it("no tsx file outside charts draws chart shapes", () => {
    const offenders = sources(root)
      .filter((file) => !file.startsWith(chartDir + sep))
      .filter((file) => drawsChartShapes(readFileSync(file, "utf8")))
      .map((file) => file.slice(root.length + 1));
    expect(offenders).toEqual([]);
  });
});

describe("path helpers", () => {
  const points = [
    { x: 0, y: 10 },
    { x: 5, y: 4 },
  ];
  it("draws a line, an area and a band", () => {
    expect(pointsPath(points)).toBe("M0.00 10.00 L5.00 4.00");
    expect(areaPath(points, 20)).toBe("M0.00 10.00 L5.00 4.00 L5.00 20 L0.00 20Z");
    expect(areaPath([], 20)).toBe("");
  });
});

describe("heat cells, sparkline and baseline", () => {
  it("renders a rect per heat cell", () => {
    const html = renderToStaticMarkup(
      <HeatCells
        label="Spend by day"
        cells={[
          { col: 0, row: 0, level: 0 },
          { col: 1, row: 0, level: 1 },
        ]}
      />,
    );
    expect(html.match(/<rect/g)).toHaveLength(2);
  });
  it("renders one path for a sparkline", () => {
    const html = renderToStaticMarkup(<Sparkline values={[1, 3, 2]} label="Trend" />);
    expect(html.match(/<path/g)).toHaveLength(1);
  });
  it("renders a baseline inside a frame", () => {
    const html = renderToStaticMarkup(
      <PlotFrame width={100} height={50} label="Frame">
        <Baseline y={50} width={100} />
      </PlotFrame>,
    );
    expect(html).toContain('y1="50"');
  });
});

describe("EndLabels", () => {
  it("reads + on a net credit", () => {
    const html = renderToStaticMarkup(
      <EndLabels labels={[{ name: "Spent", cents: -56_100, y: 0 }]} />,
    );
    expect(html).toContain("+$561");
  });
});

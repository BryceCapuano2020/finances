import { wealthLayers, wealthTimeline } from "@finances/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StackedAreaChart } from "./StackedAreaChart.tsx";

describe("StackedAreaChart", () => {
  it("draws no marks before the width is measured", () => {
    // The first render never reaches the screen, because the layout effect measures and renders
    // again before paint. Server rendering stops at the first pass, so any mark here is wasted work.
    const timeline = wealthTimeline([], [], "2026-12-01", "1M");
    const html = renderToString(
      <StackedAreaChart
        days={timeline.days}
        layers={wealthLayers(timeline.days, timeline.axis)}
        axis={timeline.axis}
        drawn={timeline}
        label="Net worth"
      />,
    );
    expect(html).toContain("wealth-chart");
    expect(html).not.toContain("<svg");
  });
});

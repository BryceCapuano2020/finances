import { describe, expect, it } from "vitest";
import { type CashFlowModeView, cashFlowViews } from "../views/cash-flow.ts";
import captured from "./cashflow-figures.json" with { type: "json" };
import { DEMO_TODAY, demoSnapshot } from "./index.ts";

const figures = (mode: CashFlowModeView) => ({
  headline: mode.headline,
  expectedIncomeCents: mode.expectedIncomeCents,
  nodes: mode.nodes.map((n) => ({
    id: n.id,
    valueCents: n.valueCents,
    projectedCents: n.projectedCents,
    landedCents: n.landedCents,
    usualCents: n.usualCents,
    avgCents: n.avgCents,
    compareCents: n.compareCents,
    changeCents: n.changeCents,
  })),
  links: mode.chart.links.map((l) => ({
    source: l.source,
    target: l.target,
    shownCents: l.shownCents,
    sharePercent: l.sharePercent,
  })),
});

const demoFigures = () => {
  const snapshot = demoSnapshot();
  const month = (m: string) => {
    const views = cashFlowViews(snapshot, `${m}-01`, `${m}-31`, DEMO_TODAY);
    return { soFar: figures(views.soFar), projected: figures(views.projected) };
  };
  return { "2030-12": month("2030-12"), "2030-11": month("2030-11") };
};

describe("demo Cash flow figures", () => {
  it("match the figures captured before the Plan column was removed", () => {
    expect(JSON.parse(JSON.stringify(demoFigures()))).toEqual(captured);
  });
});

import { formatDollars } from "@finances/core";
import type { CashFlow } from "../lib/cashflow.ts";
import { layoutSankey, spreadLabels } from "../lib/sankeyLayout.ts";
import { DirectLabel } from "./Axes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";

const W = 900;
const MIN_H = 420;
const LABEL_GAP = 15;
const NODE = 12;

const color = (id: string) =>
  id === "savings"
    ? "var(--pos)"
    : id === "deficit"
      ? "var(--neg)"
      : id.startsWith("inc:") || id === "hub"
        ? "var(--chart-1)"
        : "var(--chart-8)";

const labelYs = (nodes: { id: string; col: number; y: number; h: number }[], limit: number) => {
  const ys = new Map<string, number>();
  for (const col of [0, 1, 2, 3]) {
    const inCol = nodes.filter((n) => n.col === col);
    const spread = spreadLabels(
      inCol.map((n) => n.y + Math.max(2, n.h) / 2),
      LABEL_GAP,
      limit,
    );
    for (const [i, n] of inCol.entries()) ys.set(n.id, spread[i] ?? n.y);
  }
  return ys;
};

export const FlowChart = ({ flow }: { flow: CashFlow }) => {
  const rows = flow.nodes.filter((n) => n.col === 3).length;
  const H = Math.max(MIN_H, rows * LABEL_GAP);
  const { nodes, links } = layoutSankey(flow.nodes, flow.links, {
    width: W - 150,
    height: H,
    nodeWidth: NODE,
    pad: 8,
  });
  if (nodes.length === 0) return <p className="muted pad">No cash flow in this range.</p>;
  const ys = labelYs(nodes, H - LABEL_GAP / 2);
  return (
    <PlotFrame width={W} height={H} label="Cash flow from income to categories" className="sankey">
      {links.map((l) => (
        <path
          key={`${l.source}-${l.target}`}
          d={l.path}
          fill="none"
          stroke={color(l.target === "savings" ? "savings" : l.source)}
          strokeOpacity="0.2"
          strokeWidth={Math.max(1, l.width)}
        />
      ))}
      {nodes.map((n) => (
        <g key={n.id}>
          <rect x={n.x} y={n.y} width={NODE} height={Math.max(2, n.h)} fill={color(n.id)} rx="2" />
          <DirectLabel x={n.x + NODE + 6} y={ys.get(n.id) ?? n.y} className="sankey-label">
            {n.label} <tspan className="sankey-value">{formatDollars(n.valueCents)}</tspan>
          </DirectLabel>
        </g>
      ))}
    </PlotFrame>
  );
};

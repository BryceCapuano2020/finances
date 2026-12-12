import { formatDollars } from "@finances/core";
import type { CashFlow } from "../lib/cashflow.ts";
import { layoutSankey } from "../lib/sankeyLayout.ts";
import { DirectLabel } from "./Axes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";

const W = 900;
const H = 420;
const NODE = 12;

const color = (id: string) =>
  id === "savings"
    ? "var(--pos)"
    : id === "deficit"
      ? "var(--neg)"
      : id.startsWith("inc:") || id === "hub"
        ? "var(--chart-1)"
        : "var(--chart-8)";

export const FlowChart = ({ flow }: { flow: CashFlow }) => {
  const { nodes, links } = layoutSankey(flow.nodes, flow.links, {
    width: W - 150,
    height: H,
    nodeWidth: NODE,
    pad: 8,
  });
  if (nodes.length === 0) return <p className="muted pad">No cash flow in this range.</p>;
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
          <DirectLabel x={n.x + NODE + 6} y={n.y + Math.max(2, n.h) / 2} className="sankey-label">
            {n.label} <tspan className="sankey-value">{formatDollars(n.valueCents)}</tspan>
          </DirectLabel>
        </g>
      ))}
    </PlotFrame>
  );
};

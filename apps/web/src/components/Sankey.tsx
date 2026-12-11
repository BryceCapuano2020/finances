import { formatDollars } from "@finances/core";
import type { CashFlow } from "../lib/cashflow.ts";
import { layoutSankey } from "../lib/sankeyLayout.ts";

const W = 900;
const H = 420;
const NODE = 12;

export const Sankey = ({ flow }: { flow: CashFlow }) => {
  const { nodes, links } = layoutSankey(flow.nodes, flow.links, {
    width: W - 150,
    height: H,
    nodeWidth: NODE,
    pad: 8,
  });
  const color = (id: string) =>
    id === "savings"
      ? "var(--pos)"
      : id === "deficit"
        ? "var(--neg)"
        : id.startsWith("inc:") || id === "hub"
          ? "var(--accent)"
          : "var(--muted-strong)";
  if (nodes.length === 0) return <p className="muted pad">No cash flow in this range.</p>;
  return (
    <svg
      className="sankey"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Cash flow from income to categories"
    >
      <g transform="translate(0 0)">
        {links.map((l) => (
          <path
            key={`${l.source}-${l.target}`}
            d={l.path}
            fill="none"
            stroke={color(l.target === "savings" ? "savings" : l.source)}
            strokeOpacity="0.28"
            strokeWidth={Math.max(1, l.width)}
          />
        ))}
        {nodes.map((n) => {
          const right = n.col === 3;
          return (
            <g key={n.id}>
              <rect
                x={n.x}
                y={n.y}
                width={NODE}
                height={Math.max(2, n.h)}
                fill={color(n.id)}
                rx="2"
              />
              <text
                x={right ? n.x + NODE + 6 : n.x + NODE + 6}
                y={n.y + Math.max(2, n.h) / 2}
                dominantBaseline="middle"
                className="sankey-label"
              >
                {n.label} <tspan className="sankey-value">{formatDollars(n.valueCents)}</tspan>
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
};

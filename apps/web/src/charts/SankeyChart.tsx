import { formatDollars, formatPercent, formatSigned } from "@finances/core";
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useState,
} from "react";
import type { FlowLink, FlowNode } from "../lib/cashflow.ts";
import { layoutSankey, type PlacedNode } from "../lib/sankeyLayout.ts";
import { changeCents, changeTone, ellipsize, traceSet } from "../lib/sankeyView.ts";
import { DirectLabel } from "./Axes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { useWidth } from "./useWidth.ts";

const MIN_WIDTH = 640;
const LABEL_ROOM = 176;
const NODE = 12;
const BASE_HEIGHT = 420;
const SLOT = 36;
const LABEL_HIT = 100;
const CHAR_PX = 6.6;

const FILL: Record<FlowNode["kind"], string> = {
  income: "var(--pos)",
  netIn: "var(--text-3)",
  expected: "var(--pos)",
  fromSavings: "var(--neg)",
  hub: "var(--text)",
  group: "var(--accent)",
  saved: "var(--pos)",
  category: "var(--accent)",
};

const tintOf = (tone: "over" | "under" | null, kind: FlowNode["kind"]): string =>
  tone === "over" ? "var(--caution)" : tone === "under" ? "var(--pos)" : FILL[kind];

export interface SankeyProps {
  nodes: FlowNode[];
  links: FlowLink[];
  incomeCents: number;
  compare: boolean;
  selectedId: string | null;
  onNode(node: FlowNode): void;
}

interface Tip {
  id: string;
  link: boolean;
  x: number;
  y: number;
}

interface Point {
  clientX: number;
  clientY: number;
}

const nodeName = (n: FlowNode) => (n.kind === "netIn" ? `${n.label} net in` : n.label);
const nodeAmount = (n: FlowNode) =>
  n.kind === "netIn" || n.kind === "saved"
    ? `+${formatDollars(n.valueCents)}`
    : formatDollars(n.valueCents);
const clickable = (n: FlowNode) =>
  n.kind === "group" || n.kind === "category" || n.kind === "netIn" || n.kind === "income";

const Row = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);

const TIP_GAP = 14;
const TIP_FLIP_Y = 170;

const Tooltip = ({ at, title, children }: { at: Tip; title: string; children: ReactNode }) => (
  <div
    className="sankey-tip"
    role="tooltip"
    style={{
      left: Math.min(at.x + TIP_GAP, window.innerWidth - 280),
      top: at.y > TIP_FLIP_Y ? at.y - TIP_GAP : at.y + TIP_GAP * 2,
      transform: at.y > TIP_FLIP_Y ? "translateY(-100%)" : undefined,
    }}
  >
    <b>{title}</b>
    <dl>{children}</dl>
  </div>
);

export const SankeyChart = ({
  nodes,
  links,
  incomeCents,
  compare,
  selectedId,
  onNode,
}: SankeyProps) => {
  const [ref, measured] = useWidth();
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const W = Math.max(MIN_WIDTH, measured);
  const layout = layoutSankey(nodes, links, {
    width: W - LABEL_ROOM,
    height: BASE_HEIGHT,
    nodeWidth: NODE,
    gap: 14,
    slot: SLOT,
  });
  const H = layout.height + 12;
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const lit = traceSet(links, hover ?? selectedId ?? "");
  const tracing = (hover ?? selectedId) !== null && lit.size > 1;
  const toneOf = (n: FlowNode) => (compare ? changeTone(n.valueCents, n.usualCents) : null);

  const show = (id: string, e: Point, lit?: string) => {
    const link = lit !== undefined;
    setHover(lit ?? id);
    setTip({ id, link, x: e.clientX, y: e.clientY });
  };
  const hide = () => {
    setHover(null);
    setTip(null);
  };
  const onKey = (e: KeyboardEvent, n: FlowNode) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (clickable(n)) pick(n);
  };
  const pick = (n: FlowNode) => {
    hide();
    onNode(n);
  };
  const share = (cents: number) => (incomeCents > 0 ? formatPercent(cents / incomeCents, 0) : "-");
  const tipNode = tip && !tip.link ? byId.get(tip.id) : undefined;
  const tipLink = tip?.link
    ? layout.links.find((l) => `${l.source}>${l.target}` === tip.id)
    : undefined;
  const opened = new Set(nodes.map((n) => n.parent));
  const step = (W - LABEL_ROOM - NODE) / 3;
  const fits = (n: FlowNode) =>
    Math.floor((n.col === 3 ? LABEL_ROOM - 24 : step - NODE - 16) / CHAR_PX);

  if (layout.nodes.length === 0) return <p className="muted pad">No cash flow</p>;
  return (
    <div className="sankey-wrap" ref={ref} data-scroll-x>
      <PlotFrame
        width={W}
        height={H}
        label="Cash flow from income to spending and savings"
        className="sankey"
        role="group"
        style={{ width: W, height: H }}
        onPointerLeave={hide}
      >
        <defs>
          <pattern
            id="sankey-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--surface)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="3" />
          </pattern>
        </defs>
        {layout.links.map((l) => {
          const target = byId.get(l.target) as PlacedNode;
          const source = byId.get(l.source) as PlacedNode;
          const tone = toneOf(target);
          const on = lit.has(l.source) && lit.has(l.target);
          const base = tone ? 0.26 : 0.14;
          return (
            <path
              key={`${l.source}-${l.target}`}
              className="sankey-link"
              data-source={l.source}
              data-target={l.target}
              d={l.path}
              fill={tintOf(tone, source.kind === "hub" ? target.kind : source.kind)}
              fillOpacity={tracing ? (on ? 0.42 : 0.06) : base}
              strokeDasharray={source.kind === "expected" ? "4 3" : undefined}
              stroke={source.kind === "expected" ? "var(--pos)" : "none"}
              onPointerMove={(e) => show(`${l.source}>${l.target}`, e, l.target)}
            />
          );
        })}
        {layout.nodes.map((n) => {
          const tone = toneOf(n);
          const fill = tintOf(tone, n.kind);
          const ratio = Math.min(1, n.projectedCents / Math.max(1, n.valueCents));
          const x = n.x + NODE + 8;
          const y = n.h >= SLOT + 8 ? n.y + n.h / 2 : n.y + SLOT / 2;
          const change = tone ? changeCents(n) : null;
          const semantics = (node: FlowNode) =>
            clickable(node)
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": `${nodeName(node)} ${nodeAmount(node)}`,
                  "aria-expanded": node.kind === "group" ? opened.has(node.id) : undefined,
                  "aria-pressed": node.kind !== "group" ? node.id === selectedId : undefined,
                  onClick: () => pick(node),
                  onKeyDown: (e: KeyboardEvent) => onKey(e, node),
                  onPointerMove: (e: PointerEvent) => show(node.id, e),
                  onFocus: (e: FocusEvent<SVGGElement>) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    show(node.id, { clientX: r.right, clientY: r.top });
                  },
                  onBlur: hide,
                }
              : {
                  role: "img",
                  "aria-label": `${nodeName(node)} ${nodeAmount(node)}`,
                  onPointerMove: (e: PointerEvent) => show(node.id, e),
                };
          return (
            <g
              key={n.id}
              className="sankey-node"
              data-id={n.id}
              data-kind={n.kind}
              data-tone={tone ?? undefined}
              data-flow-id={n.id}
              {...semantics(n)}
            >
              <rect
                x={n.x}
                y={n.y}
                width={NODE}
                height={n.h}
                rx="3"
                fill={n.kind === "expected" ? "none" : fill}
                fillOpacity={n.kind === "category" ? 0.65 : 1}
                stroke={n.kind === "expected" ? fill : "none"}
                strokeDasharray={n.kind === "expected" ? "3 2" : undefined}
              />
              {ratio > 0 && n.kind !== "expected" ? (
                <rect
                  x={n.x}
                  y={n.y + n.h * (1 - ratio)}
                  width={NODE}
                  height={n.h * ratio}
                  fill="url(#sankey-hatch)"
                  style={{ color: fill }}
                  data-projected="true"
                />
              ) : null}
              <rect
                x={n.x - 6}
                y={n.y}
                width={NODE + 14 + LABEL_HIT}
                height={Math.max(n.h, SLOT)}
                fill="transparent"
              />
              <DirectLabel x={x} y={y - 8} className="sankey-label halo">
                {ellipsize(nodeName(n), fits(n))}
              </DirectLabel>
              <DirectLabel x={x} y={y + 8} className="sankey-value halo">
                {nodeAmount(n)}
                {change !== null ? (
                  <tspan className={`sankey-chip ${tone}`} dx="6">
                    {formatSigned(change)}
                  </tspan>
                ) : null}
              </DirectLabel>
            </g>
          );
        })}
      </PlotFrame>
      {tip && tipNode ? (
        <Tooltip at={tip} title={nodeName(tipNode)}>
          <Row label="Amount" value={nodeAmount(tipNode)} />
          <Row label="Share of income" value={share(tipNode.valueCents)} />
          {tipNode.usualCents !== null ? (
            <>
              <Row label="Avg month" value={formatDollars(tipNode.usualCents)} />
              <Row label="Change" value={formatSigned(changeCents(tipNode) ?? 0)} />
            </>
          ) : null}
        </Tooltip>
      ) : null}
      {tip && tipLink ? (
        <Tooltip
          at={tip}
          title={`${nodeName(byId.get(tipLink.source) as PlacedNode)} to ${nodeName(byId.get(tipLink.target) as PlacedNode)}`}
        >
          <Row label="Amount" value={formatDollars(tipLink.valueCents)} />
          <Row label="Share of income" value={share(tipLink.valueCents)} />
        </Tooltip>
      ) : null}
    </div>
  );
};

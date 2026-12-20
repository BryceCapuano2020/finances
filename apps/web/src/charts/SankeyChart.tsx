import type { FlowChartNode, FlowLinkView, FlowNodeView } from "@finances/core";
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import type { FlowNode, FlowShown } from "../lib/cashflow.ts";
import { formatDollars, formatNet, formatSigned } from "../lib/format.ts";
import { layoutSankey, type PlacedNode } from "../lib/sankeyLayout.ts";
import {
  columnSpans,
  ellipsize,
  linkKey,
  nodeTone,
  pathKeys,
  widestWord,
  wrapName,
} from "../lib/sankeyView.ts";
import { DirectLabel } from "./Axes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { measureWith, useFontsReady } from "./textWidth.ts";
import { useWidth } from "./useWidth.ts";

const NARROW = 560;
const LABEL_ROOM = 176;
const CHAR_PX = 6.6;
const CAP_SHARE = 0.28;
const NARROW_FONT = 11;
const LABEL_GAP = 5;
const LABEL_PAD = 1;
const MIN_WIDTH = 240;
const LINK_HIT = 8;
const NARROW_LINK_HIT = 24;
const WIDE_NODE = 12;
const NARROW_NODE = 8;
const BASE_HEIGHT = 420;
const WIDE_SLOT = 36;
const NARROW_SLOT = 50;
const LINE = 15;
const LABEL_HIT = 100;
const MAX_NAME_LINES = 2;
const GAP_STEP = 0.25;

const FILL: Record<FlowNode["kind"], string> = {
  income: "var(--pos)",
  netIn: "var(--text-3)",
  fromSavings: "var(--text-3)",
  hub: "var(--text)",
  group: "var(--accent)",
  saved: "var(--pos)",
  category: "var(--accent)",
};

const tintOf = (tone: "over" | "under" | null, kind: FlowNode["kind"]): string =>
  tone === "under" ? "var(--pos)" : FILL[kind];

interface Chart {
  nodes: FlowChartNode[];
  links: FlowLinkView[];
}

export interface SankeyProps extends Chart {
  figures: FlowShown;
  projected: boolean;
  avgLabel: string;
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

// DOM order is Tab order. Draw each group's children right after the group so Tab follows the
// hierarchy. Positions come from the layout, so what is drawn does not change.
const hierarchyOrder = (
  nodes: PlacedNode[],
  links: { source: string; target: string }[],
): PlacedNode[] => {
  const group = new Set(nodes.filter((n) => n.kind === "group").map((n) => n.id));
  const parentOf = new Map(
    links.filter((l) => group.has(l.source)).map((l) => [l.target, l.source]),
  );
  const isChild = (n: PlacedNode) => n.kind === "category" && parentOf.has(n.id);
  return nodes
    .filter((n) => !isChild(n))
    .flatMap((n) => [n, ...nodes.filter((c) => isChild(c) && parentOf.get(c.id) === n.id)]);
};

const nodeName = (n: FlowNode, narrow = false) =>
  n.kind === "netIn" && !narrow ? `${n.label} net in` : n.label;

const amountOf = (n: FlowNode, cents: number) =>
  n.kind === "netIn"
    ? formatNet(-cents)
    : n.kind === "saved"
      ? formatSigned(cents)
      : formatDollars(cents);
const drawnAmount = (n: FlowNode) => amountOf(n, n.valueCents);
const gapTo = (from: number, low: number, high: number) =>
  from < low ? low - from : from > high ? from - high : 0;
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
const TIP_WIDTH = 280;

const Tooltip = ({ at, title, children }: { at: Tip; title: string; children: ReactNode }) => (
  <div
    className="sankey-tip"
    role="tooltip"
    style={{
      left: Math.max(8, Math.min(at.x + TIP_GAP, window.innerWidth - TIP_WIDTH)),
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
  figures,
  projected,
  avgLabel,
  compare,
  selectedId,
  onNode,
}: SankeyProps) => {
  const [ref, measured] = useWidth();
  useFontsReady();
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const touched = useRef(false);
  const downOn = useRef<string | null>(null);
  const W = Math.max(MIN_WIDTH, measured);
  const narrow = W < NARROW;
  const NODE = narrow ? NARROW_NODE : WIDE_NODE;
  const SLOT_H = narrow ? NARROW_SLOT : WIDE_SLOT;
  const linkHit = narrow ? NARROW_LINK_HIT : LINK_HIT;
  const label = measureWith(NARROW_FONT, 400);
  const value = measureWith(NARROW_FONT, 600);
  const shownCols = [...new Set(nodes.map((n) => n.col))].sort((a, b) => a - b);
  const lastColumn = shownCols.at(-1) ?? 0;
  const cap = W * CAP_SHARE;
  const needOf = (col: number): number =>
    Math.max(
      0,
      ...nodes
        .filter((n) => n.col === col)
        .map((n) => Math.max(widestWord(nodeName(n, true), label), value(drawnAmount(n)))),
    );
  const overhead = NODE + LABEL_GAP + LABEL_PAD;
  const allSpans = narrow
    ? columnSpans(
        shownCols.map((col) => needOf(col) + overhead),
        W,
        cap + overhead,
      )
    : undefined;
  const labelRoom = allSpans ? (allSpans.at(-1) ?? 0) - NODE : LABEL_ROOM;
  const spans = allSpans?.slice(0, -1);
  const layout = layoutSankey(nodes, links, {
    width: W - labelRoom,
    height: BASE_HEIGHT,
    nodeWidth: NODE,
    gap: 14,
    slot: SLOT_H,
    ...(spans && { spans }),
  });
  const H = layout.height + 12;
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const figure = (id: string): FlowNodeView | undefined => figures.byId.get(id);
  const valueFor = (n: FlowNode) => {
    const view = figure(n.id);
    return (projected ? view?.valueCents : view?.landedCents) ?? n.valueCents;
  };
  const nodeAmount = (n: FlowNode) => amountOf(n, valueFor(n));
  const litKeys =
    hover !== null && links.some((l) => linkKey(l) === hover)
      ? new Set([hover])
      : pathKeys(nodes, links, hover ?? selectedId ?? "");
  const tracing = (hover ?? selectedId) !== null && litKeys.size > 0;
  const toneOf = (n: FlowNodeView) => (compare ? nodeTone(n) : null);

  const show = (id: string, e: Point, lit?: string) => {
    setHover(lit ?? id);
    setTip({ id, link: lit !== undefined, x: e.clientX, y: e.clientY });
  };
  const hide = () => {
    setHover(null);
    setTip(null);
  };
  useEffect(() => {
    if (!tip) return;
    const outside = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      setHover(null);
      setTip(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [tip, ref]);
  const pointIn = (e: PointerEvent<SVGSVGElement>): DOMPoint => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = box.width > 0 ? W / box.width : 1;
    return new DOMPoint((e.clientX - box.left) * scale, (e.clientY - box.top) * scale);
  };
  const hitBox = (n: PlacedNode) => {
    const mid = n.h >= SLOT_H + 8 ? n.y + n.h / 2 : n.y + SLOT_H / 2;
    const tall = narrow && n.h > SLOT_H;
    return {
      left: n.x - 6,
      right: n.x + NODE + 14 + hitOf(n),
      top: tall ? mid - SLOT_H / 2 : n.y,
      bottom: tall ? mid + SLOT_H / 2 : n.y + Math.max(n.h, SLOT_H),
    };
  };
  const drawnAt = (svg: SVGSVGElement, p: DOMPoint): PlacedNode | undefined =>
    [...svg.querySelectorAll<SVGGElement>(".sankey-node")]
      .filter((g) =>
        [...g.querySelectorAll<SVGGraphicsElement>("text, rect:not([fill='transparent'])")].some(
          (el) => {
            const b = el.getBBox();
            return gapTo(p.x, b.x, b.x + b.width) === 0 && gapTo(p.y, b.y, b.y + b.height) === 0;
          },
        ),
      )
      .map((g) => byId.get(g.dataset.id ?? ""))
      .find((n) => n !== undefined);
  const boxedAt = (p: DOMPoint): PlacedNode | undefined =>
    layout.nodes.find((n) => {
      const b = hitBox(n);
      return gapTo(p.x, b.left, b.right) === 0 && gapTo(p.y, b.top, b.bottom) === 0;
    });
  const fillGap = (path: SVGPathElement, p: DOMPoint): number => {
    for (let d = 0; d <= linkHit / 2; d += GAP_STEP)
      if (
        path.isPointInFill(new DOMPoint(p.x, p.y - d)) ||
        path.isPointInFill(new DOMPoint(p.x, p.y + d))
      )
        return d;
    return Number.POSITIVE_INFINITY;
  };
  const bandAt = (svg: SVGSVGElement, p: DOMPoint) => {
    const best = [...svg.querySelectorAll<SVGPathElement>(".sankey-link")]
      .map((path, at) => ({
        at,
        gap:
          path.isPointInFill(p) || path.isPointInStroke(p)
            ? Math.min(fillGap(path, p), linkHit)
            : Number.POSITIVE_INFINITY,
      }))
      .reduceRight<{ at: number; gap: number } | null>(
        (found, next) => (next.gap < (found?.gap ?? Number.POSITIVE_INFINITY) ? next : found),
        null,
      );
    return best ? layout.links[best.at] : undefined;
  };
  const nearest = (p: DOMPoint): PlacedNode | undefined => {
    const cost = (n: PlacedNode) =>
      Math.hypot(
        gapTo(p.x, n.x - 6, n.x + NODE + 14 + hitOf(n)),
        gapTo(p.y, n.y, n.y + Math.max(n.h, SLOT_H)),
      ) *
        1000 +
      Math.abs(p.x - (n.x + NODE / 2));
    return layout.nodes.reduce<PlacedNode | undefined>(
      (best, n) => (best === undefined || cost(n) < cost(best) ? n : best),
      undefined,
    );
  };
  const follow = (e: PointerEvent<SVGSVGElement>): string | null => {
    touched.current = e.pointerType === "touch";
    const p = pointIn(e);
    const node = narrow ? drawnAt(e.currentTarget, p) : boxedAt(p);
    const link = node ? undefined : bandAt(e.currentTarget, p);
    if (link) {
      show(linkKey(link), e, linkKey(link));
      return linkKey(link);
    }
    const found = node ?? nearest(p);
    if (found) show(found.id, e);
    return found?.id ?? null;
  };
  const press = (e: PointerEvent<SVGSVGElement>) => {
    downOn.current = follow(e);
  };
  const leave = (e: PointerEvent) => {
    if (e.pointerType !== "touch") hide();
  };
  const onKey = (e: KeyboardEvent, n: FlowNode) => {
    touched.current = false;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (clickable(n)) pick(n);
  };
  const pick = (n: FlowNode) => {
    if (touched.current && downOn.current !== n.id) return;
    if (!touched.current) hide();
    onNode(n);
  };
  const percent = (value: number | null | undefined) => (value == null ? "-" : `${value}%`);
  const tipNode = tip && !tip.link ? byId.get(tip.id) : undefined;
  const tipFigure = tipNode ? figure(tipNode.id) : undefined;
  const tipLink = tip?.link ? links.find((l) => linkKey(l) === tip.id) : undefined;
  const opened = new Set(nodes.map((n) => n.parent));
  const roomOf = (n: FlowNode): number => {
    const index = shownCols.indexOf(n.col);
    return n.col === lastColumn
      ? labelRoom - LABEL_GAP - LABEL_PAD
      : (spans?.[index] ?? 0) - NODE - LABEL_GAP - LABEL_PAD;
  };
  const wideColumns = shownCols.length;
  const wideStep = (W - labelRoom - NODE) / Math.max(1, wideColumns - 1);
  const wideFits = (n: FlowNode) =>
    Math.floor((n.col === lastColumn ? labelRoom - 24 : wideStep - NODE - 12) / CHAR_PX);
  const hitOf = (n: FlowNode): number =>
    narrow ? Math.min(LABEL_HIT, Math.max(...nameLines(n).map(label), 24) + 8) : LABEL_HIT;
  // The name starts with the drawn text. Narrow labels drop "net in", so it moves to the end.
  const nodeLabel = (n: FlowNode) =>
    `${nodeName(n, narrow)} ${nodeAmount(n)}${narrow && n.kind === "netIn" ? ", net in" : ""}`;
  const nameLines = (n: FlowNode): string[] =>
    narrow ? wrapName(nodeName(n, true), roomOf(n), label, MAX_NAME_LINES) : [nodeName(n)];

  if (layout.nodes.length === 0) return <p className="muted pad">No cash flow</p>;
  return (
    <div className="sankey-wrap" ref={ref} data-scroll-x>
      <PlotFrame
        width={W}
        height={H}
        label="Cash flow from income to spending and savings"
        className={narrow ? "sankey narrow" : "sankey"}
        role="group"
        style={{ width: W, height: H }}
        onPointerMove={follow}
        onPointerDown={press}
        onPointerLeave={leave}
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
          const on = litKeys.has(linkKey(l));
          const base = tone ? 0.26 : 0.14;
          return (
            <path
              key={`${l.source}-${l.target}`}
              className="sankey-link"
              data-source={l.source}
              data-target={l.target}
              d={l.path}
              fill={tintOf(tone, target.col >= 2 ? target.kind : source.kind)}
              fillOpacity={tracing ? (on ? 0.42 : 0.06) : base}
              stroke="transparent"
              strokeWidth={linkHit}
            />
          );
        })}
        {hierarchyOrder(layout.nodes, layout.links).map((n) => {
          const tone = toneOf(n);
          const fill = tintOf(tone, n.kind);
          const ratio = n.projectedFill;
          const x = n.x + NODE + (narrow ? LABEL_GAP : 8);
          const y = n.h >= SLOT_H + 8 ? n.y + n.h / 2 : n.y + SLOT_H / 2;
          const change = tone ? (figure(n.id)?.changeCents ?? null) : null;
          const hit = hitBox(n);
          const semantics = (node: FlowNode) =>
            clickable(node)
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": nodeLabel(node),
                  "aria-expanded": node.kind === "group" ? opened.has(node.id) : undefined,
                  "aria-pressed": node.kind !== "group" ? node.id === selectedId : undefined,
                  onClick: () => pick(node),
                  onKeyDown: (e: KeyboardEvent) => onKey(e, node),
                  onFocus: (e: FocusEvent<SVGGElement>) => {
                    if (touched.current && !e.currentTarget.matches(":focus-visible")) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    show(node.id, { clientX: r.right, clientY: r.top });
                  },
                  onBlur: () => {
                    if (!touched.current) hide();
                  },
                }
              : {
                  role: "img",
                  "aria-label": nodeLabel(node),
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
                fill={fill}
                fillOpacity={n.kind === "category" ? 0.65 : 1}
              />
              {ratio > 0 ? (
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
                x={hit.left}
                y={hit.top}
                width={hit.right - hit.left}
                height={hit.bottom - hit.top}
                fill="transparent"
              />
              {nameLines(n).map((line, i, all) => (
                <DirectLabel
                  key={line}
                  x={x}
                  y={y - 8 - (all.length - 1 - i) * LINE}
                  className="sankey-label halo"
                >
                  {narrow || i < all.length - 1 ? line : ellipsize(line, wideFits(n))}
                </DirectLabel>
              ))}
              <DirectLabel x={x} y={y + 8} className="sankey-value halo">
                {figure(n.id)?.showValue === false ? null : nodeAmount(n)}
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
          <Row label="Share of income" value={percent(tipFigure?.sharePercent)} />
          {tipNode.projectedCents > 0 ? (
            <Row label="Expected" value={formatDollars(tipNode.projectedCents)} />
          ) : null}
          {tipFigure?.hasUsual ? (
            <>
              <Row label={avgLabel} value={formatDollars(tipFigure.avgCents ?? 0)} />
              {tipFigure.usualCents !== null ? (
                <Row label="Avg by today" value={formatDollars(tipFigure.usualCents)} />
              ) : null}
              <Row label="Change" value={formatSigned(tipFigure.changeCents ?? 0)} />
            </>
          ) : null}
        </Tooltip>
      ) : null}
      {tip && tipLink ? (
        <Tooltip
          at={tip}
          title={`${nodeName(byId.get(tipLink.source) as PlacedNode)} to ${nodeName(byId.get(tipLink.target) as PlacedNode)}`}
        >
          <Row label="Amount" value={formatDollars(tipLink.shownCents)} />
          <Row label="Share of income" value={percent(tipLink.sharePercent)} />
        </Tooltip>
      ) : null}
    </div>
  );
};

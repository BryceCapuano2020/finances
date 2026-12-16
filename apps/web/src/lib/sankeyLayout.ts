import type { FlowLink, FlowNode } from "./cashflow.ts";

export interface LayoutOptions {
  width: number;
  height: number;
  nodeWidth: number;
  gap: number;
  slot: number;
  spans?: number[];
}

export interface PlacedNode extends FlowNode {
  x: number;
  y: number;
  h: number;
}

export interface PlacedLink {
  source: string;
  target: string;
  valueCents: number;
  width: number;
  path: string;
}

const MIN_BAR = 3;
const CHILD_GAP = 6;

export const layoutSankey = (
  nodes: FlowNode[],
  links: FlowLink[],
  { width, height, nodeWidth, gap, slot, spans }: LayoutOptions,
): { nodes: PlacedNode[]; links: PlacedLink[]; height: number } => {
  const hubNode = nodes.find((n) => n.kind === "hub");
  const whole =
    hubNode?.valueCents ??
    nodes.filter((n) => n.col === 2).reduce((sum, n) => sum + n.valueCents, 0);
  if (whole <= 0) return { nodes: [], links: [], height: 0 };
  const cols = [0, 1, 2, 3].filter((c) => nodes.some((n) => n.col === c));
  const step = (width - nodeWidth) / (cols.length - 1);
  const starts = cols.map((_, i) =>
    spans ? spans.slice(0, i).reduce((sum, w) => sum + w, 0) : i * step,
  );
  const scale = height / whole;
  const placed = new Map<string, PlacedNode>(
    nodes.map((n) => [
      n.id,
      {
        ...n,
        x: starts[cols.indexOf(n.col)] ?? 0,
        y: 0,
        h: Math.max(MIN_BAR, n.valueCents * scale),
      },
    ]),
  );
  const inCol = (c: number) => [...placed.values()].filter((n) => n.col === c);

  let y = 0;
  for (const group of inCol(2)) {
    group.y = y;
    let cy = y;
    for (const child of inCol(3).filter((c) => c.parent === group.id)) {
      child.y = cy;
      cy += Math.max(child.h + CHILD_GAP, slot);
    }
    y += Math.max(group.h, slot, cy - y) + gap;
  }
  const bottom = Math.max(0, ...[...inCol(2), ...inCol(3)].map((n) => n.y + n.h));
  const hub = hubNode ? (placed.get(hubNode.id) as PlacedNode) : null;
  if (hub) hub.y = Math.max(0, (bottom - hub.h) / 2);
  const middle = hub ? hub.y + hub.h / 2 : bottom / 2;

  const sources = inCol(0);
  const stack = sources.reduce((t, n) => t + Math.max(n.h, slot), 0) + (sources.length - 1) * gap;
  let sy = middle - stack / 2;
  for (const n of sources) {
    n.y = sy;
    sy += Math.max(n.h, slot) + gap;
  }
  const top = Math.min(0, ...[...placed.values()].map((n) => n.y));
  if (top < 0) for (const n of placed.values()) n.y -= top;

  const out = new Map<string, number>();
  const into = new Map<string, number>();
  const ribbons: PlacedLink[] = [];
  for (const l of links) {
    const s = placed.get(l.source);
    const t = placed.get(l.target);
    if (!s || !t) continue;
    const w = l.valueCents * scale;
    const y0 = s.y + (out.get(s.id) ?? 0);
    const y1 = t.y + (into.get(t.id) ?? 0);
    out.set(s.id, (out.get(s.id) ?? 0) + w);
    into.set(t.id, (into.get(t.id) ?? 0) + w);
    const x0 = s.x + nodeWidth;
    const mid = (x0 + t.x) / 2;
    ribbons.push({
      source: l.source,
      target: l.target,
      valueCents: l.valueCents,
      width: w,
      path: `M${x0} ${y0}C${mid} ${y0} ${mid} ${y1} ${t.x} ${y1}L${t.x} ${y1 + w}C${mid} ${y1 + w} ${mid} ${y0 + w} ${x0} ${y0 + w}Z`,
    });
  }
  const all = [...placed.values()];
  return {
    nodes: all,
    links: ribbons,
    height: Math.max(...all.map((n) => n.y + Math.max(n.h, slot))),
  };
};

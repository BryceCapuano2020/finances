import type { FlowLink, FlowNode } from "./cashflow.ts";

export interface LayoutOptions {
  width: number;
  height: number;
  nodeWidth: number;
  pad: number;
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

export const layoutSankey = (
  nodes: FlowNode[],
  links: FlowLink[],
  { width, height, nodeWidth, pad }: LayoutOptions,
): { nodes: PlacedNode[]; links: PlacedLink[] } => {
  const cols = [0, 1, 2, 3] as const;
  const used = cols.filter((c) => nodes.some((n) => n.col === c));
  const scales = used.map((c) => {
    const list = nodes.filter((n) => n.col === c);
    const total = list.reduce((s, n) => s + n.valueCents, 0);
    return total > 0 ? (height - pad * (list.length - 1)) / total : 0;
  });
  const scale = Math.min(...scales.filter((s) => s > 0), Number.POSITIVE_INFINITY);
  const step = used.length > 1 ? (width - nodeWidth) / (used.length - 1) : 0;

  const placed: PlacedNode[] = [];
  for (const [i, c] of used.entries()) {
    let y = 0;
    for (const n of nodes.filter((x) => x.col === c)) {
      const h = n.valueCents * scale;
      placed.push({ ...n, x: i * step, y, h });
      y += h + pad;
    }
  }
  const byId = new Map(placed.map((n) => [n.id, n]));
  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();

  const placedLinks: PlacedLink[] = [];
  for (const l of links) {
    const s = byId.get(l.source);
    const t = byId.get(l.target);
    if (!s || !t) continue;
    const w = l.valueCents * scale;
    const y0 = s.y + (outOffset.get(s.id) ?? 0) + w / 2;
    const y1 = t.y + (inOffset.get(t.id) ?? 0) + w / 2;
    outOffset.set(s.id, (outOffset.get(s.id) ?? 0) + w);
    inOffset.set(t.id, (inOffset.get(t.id) ?? 0) + w);
    const x0 = s.x + nodeWidth;
    const x1 = t.x;
    const mid = (x0 + x1) / 2;
    placedLinks.push({
      source: l.source,
      target: l.target,
      valueCents: l.valueCents,
      width: w,
      path: `M${x0} ${y0} C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`,
    });
  }
  return { nodes: placed, links: placedLinks };
};

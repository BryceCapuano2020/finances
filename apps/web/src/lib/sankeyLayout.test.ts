import { describe, expect, it } from "vitest";
import type { FlowLink, FlowNode } from "./cashflow.ts";
import { layoutSankey } from "./sankeyLayout.ts";

const node = (id: string, col: FlowNode["col"], valueCents: number, parent?: string): FlowNode => ({
  id,
  label: id,
  col,
  kind: ["income", "hub", "group", "category"][col] as FlowNode["kind"],
  valueCents,
  projectedCents: 0,
  usualCents: null,
  avgCents: null,
  ...(parent ? { parent } : {}),
});

const nodes = [
  node("a", 0, 100000),
  node("hub", 1, 100000),
  node("g1", 2, 60000),
  node("g2", 2, 40000),
  node("c1", 3, 60000, "g1"),
  node("c2", 3, 1000, "g2"),
  node("c3", 3, 39000, "g2"),
];
const links: FlowLink[] = [
  { source: "a", target: "hub", valueCents: 100000 },
  { source: "hub", target: "g1", valueCents: 60000 },
  { source: "hub", target: "g2", valueCents: 40000 },
  { source: "g1", target: "c1", valueCents: 60000 },
  { source: "g2", target: "c2", valueCents: 1000 },
  { source: "g2", target: "c3", valueCents: 39000 },
];
const options = { width: 800, height: 400, nodeWidth: 12, gap: 10, slot: 34 };
const out = layoutSankey(nodes, links, options);
const at = (id: string) => out.nodes.find((n) => n.id === id);

describe("layoutSankey", () => {
  it("places the columns left to right", () => {
    expect(at("a")?.x).toBe(0);
    expect(at("hub")?.x).toBeLessThan(at("g1")?.x ?? 0);
    expect(at("g1")?.x).toBeLessThan(at("c1")?.x ?? 0);
  });

  it("spreads the shown columns over the full width when categories are hidden", () => {
    const flat = layoutSankey(
      nodes.filter((n) => n.col < 3),
      links.slice(0, 3),
      options,
    );
    const last = flat.nodes.find((n) => n.id === "g1");
    expect((last?.x ?? 0) + options.nodeWidth).toBe(options.width);
  });

  it("sizes every node on the hub scale", () => {
    expect(at("hub")?.h).toBe(400);
    expect(at("g1")?.h).toBeCloseTo(240);
  });

  it("gives every node at least a label slot so labels never touch", () => {
    const col3 = out.nodes.filter((n) => n.col === 3).sort((p, q) => p.y - q.y);
    for (const [i, n] of col3.entries()) {
      const next = col3[i + 1];
      if (next) expect(next.y - n.y).toBeGreaterThanOrEqual(34);
    }
  });

  it("keeps each category beside its group", () => {
    expect(at("c1")?.y).toBe(at("g1")?.y);
    expect(at("c2")?.y).toBe(at("g2")?.y);
  });

  it("centers the hub on its groups", () => {
    const hub = at("hub");
    const bottom = Math.max(...out.nodes.filter((n) => n.col >= 2).map((n) => n.y + n.h));
    expect((hub?.y ?? 0) + (hub?.h ?? 0) / 2).toBeCloseTo(bottom / 2, 0);
  });

  it("draws a ribbon per link as wide as its value", () => {
    expect(out.links).toHaveLength(6);
    const link = out.links.find((l) => l.target === "g1");
    expect(link?.width).toBeCloseTo(240);
    expect(link?.path.endsWith("Z")).toBe(true);
  });

  it("is empty without nodes", () => {
    expect(layoutSankey([], [], options)).toEqual({ nodes: [], links: [], height: 0 });
  });
});

describe("layoutSankey without a hub", () => {
  const bare = nodes.filter((n) => n.kind !== "hub");
  const direct: FlowLink[] = [
    { source: "a", target: "g1", valueCents: 60000 },
    { source: "a", target: "g2", valueCents: 40000 },
    { source: "g1", target: "c1", valueCents: 60000 },
  ];
  const result = layoutSankey(bare, direct, options);
  const find = (id: string) => result.nodes.find((n) => n.id === id);

  it("sizes nodes on the scale of what the groups add up to", () => {
    expect(find("g1")?.h).toBe(240);
    expect(find("a")?.h).toBe(400);
  });

  it("centers the sources on the groups and draws every link", () => {
    const bottom = Math.max(...result.nodes.filter((n) => n.col >= 2).map((n) => n.y + n.h));
    expect((find("a")?.y ?? 0) + (find("a")?.h ?? 0) / 2).toBeCloseTo(bottom / 2, 0);
    expect(result.links).toHaveLength(3);
  });

  it("is empty with nothing to size against", () => {
    expect(layoutSankey([], [], options).nodes).toEqual([]);
  });
});

describe("layoutSankey spans", () => {
  it("places each column by its own span", () => {
    const spanned = layoutSankey(nodes, links, { ...options, spans: [10, 20, 30] });
    expect(spanned.nodes.find((n) => n.id === "hub")?.x).toBe(10);
    expect(spanned.nodes.find((n) => n.id === "g1")?.x).toBe(30);
    expect(spanned.nodes.find((n) => n.id === "c1")?.x).toBe(60);
  });
});

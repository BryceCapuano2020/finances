import { describe, expect, it } from "vitest";
import type { FlowLink, FlowNode } from "./cashflow.ts";
import { layoutSankey } from "./sankeyLayout.ts";

const nodes: FlowNode[] = [
  { id: "a", label: "A", col: 0, valueCents: 100 },
  { id: "b", label: "B", col: 1, valueCents: 60 },
  { id: "c", label: "C", col: 1, valueCents: 40 },
];
const links: FlowLink[] = [
  { source: "a", target: "b", valueCents: 60 },
  { source: "a", target: "c", valueCents: 40 },
];

describe("layoutSankey", () => {
  const out = layoutSankey(nodes, links, { width: 400, height: 200, nodeWidth: 10, pad: 10 });
  it("places columns left to right", () => {
    const x = (id: string) => out.nodes.find((n) => n.id === id)?.x ?? -1;
    expect(x("a")).toBe(0);
    expect(x("b")).toBe(390);
  });
  it("sizes nodes by value on one scale and stacks with padding", () => {
    const b = out.nodes.find((n) => n.id === "b");
    const c = out.nodes.find((n) => n.id === "c");
    expect(b?.h).toBeCloseTo(((200 - 10) * 60) / 100);
    expect(c?.y).toBeCloseTo((b?.y ?? 0) + (b?.h ?? 0) + 10);
  });
  it("makes a link path per link with matching thickness", () => {
    expect(out.links.length).toBe(2);
    expect(out.links[0]?.width).toBeCloseTo(out.nodes.find((n) => n.id === "b")?.h ?? 0);
    expect(out.links[0]?.path.startsWith("M")).toBe(true);
  });
});

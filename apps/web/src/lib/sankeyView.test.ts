import type { FlowNodeView } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { FlowLink, FlowNode } from "./cashflow.ts";
import { setShowCents } from "./format.ts";
import {
  columnSpans,
  ellipsize,
  linkKey,
  nodeTone,
  pathKeys,
  signedCents,
  tableOrder,
  visibleFlow,
  widestWord,
  wrapName,
} from "./sankeyView.ts";

const node = (
  id: string,
  col: FlowNode["col"],
  valueCents: number,
  extra: Partial<FlowNode> = {},
): FlowNode => ({
  id,
  label: id,
  col,
  kind: "category",
  valueCents,
  projectedCents: 0,
  usualCents: null,
  avgCents: null,
  ...extra,
});

const nodes = [
  node("inc", 0, 100),
  node("hub", 1, 100, { kind: "hub" }),
  node("g1", 2, 60, { kind: "group" }),
  node("g2", 2, 40, { kind: "group" }),
  node("c1", 3, 60, { parent: "g1" }),
  node("c2", 3, 40, { parent: "g2" }),
];
const links: FlowLink[] = [
  { source: "inc", target: "hub", valueCents: 100 },
  { source: "hub", target: "g1", valueCents: 60 },
  { source: "hub", target: "g2", valueCents: 40 },
  { source: "g1", target: "c1", valueCents: 60 },
  { source: "g2", target: "c2", valueCents: 40 },
];
const flow = { nodes, links };

describe("visibleFlow", () => {
  it("hides categories at the group level", () => {
    const v = visibleFlow(flow, new Set());
    expect(v.nodes.map((n) => n.id)).toEqual(["inc", "hub", "g1", "g2"]);
    expect(v.links).toHaveLength(3);
  });
  it("opens one group in place", () => {
    const open = visibleFlow(flow, new Set(["g1"]));
    expect(open.nodes.map((n) => n.id)).toEqual(["inc", "hub", "g1", "g2", "c1"]);
    expect(open.links.some((l) => l.target === "c2")).toBe(false);
  });
  it("shows every category when every group is open", () => {
    expect(visibleFlow(flow, new Set(["g1", "g2"])).nodes).toHaveLength(6);
  });
});

describe("pathKeys", () => {
  it("lights the path from the hub to a category and nothing else", () => {
    expect([...pathKeys(nodes, links, "c1")].sort()).toEqual(["g1>c1", "hub>g1"]);
  });
  it("lights only the link of a left band", () => {
    expect([...pathKeys(nodes, links, "inc")]).toEqual(["inc>hub"]);
  });
  it("lights a group with its own links", () => {
    expect([...pathKeys(nodes, links, "g1")].sort()).toEqual(["g1>c1", "hub>g1"]);
  });
  it("names a link by its ends", () => {
    expect(linkKey(links[1] as FlowLink)).toBe("hub>g1");
  });
});

const viewNode = (valueCents: number, extra: Partial<FlowNodeView>): FlowNodeView => ({
  ...node("v", 3, valueCents),
  landedCents: valueCents,
  hasUsual: false,
  panelCents: valueCents,
  compareCents: null,
  changeCents: null,
  sharePercent: null,
  projectedFill: 0,
  showValue: true,
  ...extra,
});

describe("nodeTone", () => {
  it("reads a net-in node as under when money came in", () => {
    expect(nodeTone(viewNode(50000, { kind: "netIn", compareCents: 8000 }))).toBe("under");
  });
  it("compares a node with the basis core gives its mode", () => {
    expect(nodeTone(viewNode(45000, { compareCents: 12700 }))).toBe("over");
    expect(nodeTone(viewNode(45000, { compareCents: 43600 }))).toBeNull();
  });
  it("keeps the tone when the usual by today is hidden", () => {
    const n = viewNode(45000, { usualCents: null, avgCents: 12700, compareCents: 12700 });
    expect(nodeTone(n)).toBe("over");
  });
});

describe("tableOrder", () => {
  it("lists each category under its group and Saved last", () => {
    const rows = tableOrder([
      node("inc", 0, 100, { kind: "income" }),
      node("hub", 1, 100, { kind: "hub" }),
      node("g1", 2, 60, { kind: "group" }),
      node("g2", 2, 30, { kind: "group" }),
      node("saved", 2, 10, { kind: "saved" }),
      node("c1", 3, 60, { parent: "g1" }),
      node("c2", 3, 30, { parent: "g2" }),
    ]);
    expect(rows.map((n) => n.id)).toEqual(["inc", "g1", "c1", "g2", "c2", "saved"]);
  });
  });

  it("puts Spent after the groups and before Saved", () => {
    const rows = tableOrder([
      node("inc", 0, 100, { kind: "income" }),
      node("saved", 2, 10, { kind: "saved" }),
      node("sum:spent", 2, 90, { kind: "spent" }),
      node("g1", 2, 90, { kind: "group" }),
    ]);
    expect(rows.map((n) => n.id)).toEqual(["inc", "g1", "sum:spent", "saved"]);
  });

  it("lists one row when a group and its only category share a name", () => {
    const rows = tableOrder([
      node("hub", 1, 100, { kind: "hub" }),
      node("g1", 2, 60, { kind: "group", label: "Uncategorized" }),
      node("g2", 2, 40, { kind: "group", label: "Food" }),
      node("c1", 3, 60, { parent: "g1", label: "Uncategorized" }),
      node("c2", 3, 25, { parent: "g2", label: "Groceries" }),
      node("c3", 3, 15, { parent: "g2", label: "Food" }),
    ]);
    expect(rows.map((n) => n.id)).toEqual(["c1", "g2", "c2", "c3"]);
  });
});

describe("ellipsize", () => {
  it("cuts long names with an ellipsis and leaves short ones", () => {
    expect(ellipsize("Restaurants, takeout and late", 12)).toBe("Restaurants\u2026");
    expect(ellipsize("Groceries", 12)).toBe("Groceries");
  });
});

describe("signedCents", () => {
  it("shows whole dollars without a minus, and cents once turned on", () => {
    expect(signedCents(-6624)).toBe("$66");
    expect(signedCents(1500)).toBe("+$15");
    setShowCents(true);
    expect(signedCents(-6624)).toBe("$66.24");
    expect(signedCents(1500)).toBe("+$15.00");
    setShowCents(false);
  });
});

const px = (text: string) => text.length * 6;

describe("wrapName", () => {
  it("wraps on spaces and leaves short names alone", () => {
    expect(wrapName("Coffee shops", 80, px, 2)).toEqual(["Coffee shops"]);
    expect(wrapName("Gas & electric", 60, px, 2)).toEqual(["Gas &", "electric"]);
  });

  it("never breaks inside a word", () => {
    expect(wrapName("Uncategorized", 100, px, 2)).toEqual(["Uncategorized"]);
    expect(wrapName("Uncategorized", 40, px, 2)).toEqual(["Uncat\u2026"]);
  });
});

describe("columnSpans", () => {
  it("shares spare room equally and scales down when short", () => {
    expect(columnSpans([40, 60], 120, 100)).toEqual([50, 70]);
    expect(columnSpans([60, 60], 60, 100)).toEqual([30, 30]);
  });

  const normal = [70, 51, 90, 90];
  const cases = [
    { width: 390, available: 324 },
    { width: 375, available: 309 },
  ];
  for (const { width, available } of cases) {
    for (const [name, at] of [
      ["first", 0],
      ["middle", 2],
      ["last", 3],
    ] as const) {
      for (const word of [34, 76]) {
        it(`keeps the other columns whole with a ${word} character word in the ${name} column at ${width}`, () => {
          const needs = normal.map((n, i) => (i === at ? word * 6 + 14 : n));
          const spans = columnSpans(needs, available, available * 0.28 + 14);
          spans.forEach((span, i) => {
            if (i === at) expect(span).toBeGreaterThan(0);
            else expect(span).toBeGreaterThanOrEqual(normal[i] ?? 0);
          });
          expect(spans.reduce((sum, n) => sum + n, 0)).toBeCloseTo(available);
        });
      }
    }
  }

  it("falls back to a shared split when normal words do not fit", () => {
    const spans = columnSpans([100, 100, 100, 500], 200, 150);
    expect(spans.reduce((sum, n) => sum + n, 0)).toBeCloseTo(200);
    for (const span of spans) expect(span).toBeGreaterThan(0);
  });
});

describe("widestWord", () => {
  it("measures the longest word", () => {
    expect(widestWord("Gas & electric", px)).toBe(48);
  });
});

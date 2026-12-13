import { describe, expect, it } from "vitest";
import type { FlowLink, FlowNode } from "./cashflow.ts";
import {
  activitySorts,
  changeCents,
  changeTone,
  ellipsize,
  shownFigures,
  signedCents,
  sliderMaxDollars,
  tableOrder,
  traceSet,
  visibleFlow,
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

describe("traceSet", () => {
  it("lights the path from income to the category and nothing else", () => {
    expect([...traceSet(links, "c1")].sort()).toEqual(["c1", "g1", "hub", "inc"]);
  });
  it("lights everything downstream of a source", () => {
    expect(traceSet(links, "inc").size).toBe(6);
  });
});

describe("changeTone", () => {
  it("is over or under only past 5% and $10 of usual", () => {
    expect(changeTone(20000, 10000)).toBe("over");
    expect(changeTone(5000, 10000)).toBe("under");
    expect(changeTone(10400, 10000)).toBeNull();
    expect(changeTone(10800, 10000)).toBeNull();
    expect(changeTone(100000, null)).toBeNull();
  });
});

describe("activitySorts", () => {
  const rows = [
    { date: "2030-12-02", amountCents: -500 },
    { date: "2030-12-09", amountCents: 9000 },
    { date: "2030-12-05", amountCents: -2000 },
  ];
  const order = (key: keyof typeof activitySorts) =>
    [...rows].sort(activitySorts[key]).map((r) => r.amountCents);
  it("sorts newest, oldest, biggest and smallest", () => {
    expect(order("newest")).toEqual([9000, -2000, -500]);
    expect(order("oldest")).toEqual([-500, -2000, 9000]);
    expect(order("biggest")).toEqual([9000, -2000, -500]);
    expect(order("smallest")).toEqual([-500, -2000, 9000]);
  });
});

describe("changeCents", () => {
  it("measures a net-in category as a swing from usual spend", () => {
    const refunded = node("r", 0, 500, { kind: "netIn", usualCents: 800 });
    expect(changeCents(refunded)).toBe(-1300);
  });
  it("takes the difference of the rounded dollars the chart shows", () => {
    expect(changeCents(node("a", 3, 2150, { usualCents: 2049 }))).toBe(200);
  });
  it("is the amount less usual for a spend node and null without usual", () => {
    expect(changeCents(node("a", 3, 900, { usualCents: 400 }))).toBe(500);
    expect(changeCents(node("a", 3, 900))).toBeNull();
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

describe("sliderMaxDollars", () => {
  it("depends on the base figures, never on the plan", () => {
    expect(sliderMaxDollars(43600, 16100)).toBe(880);
    expect(sliderMaxDollars(null, 1000)).toBe(100);
  });
});

describe("ellipsize", () => {
  it("cuts long names with an ellipsis and leaves short ones", () => {
    expect(ellipsize("Restaurants, takeout and late", 12)).toBe("Restaurants\u2026");
    expect(ellipsize("Groceries", 12)).toBe("Groceries");
  });
});

describe("signedCents", () => {
  it("keeps cents and uses one minus glyph", () => {
    expect(signedCents(-6624)).toBe("\u2212$66.24");
    expect(signedCents(1500)).toBe("+$15.00");
  });
});

describe("shownFigures", () => {
  const rows = [
    node("g", 2, 70000, { kind: "group", avgCents: 70000, usualCents: 50000 }),
    node("a", 3, 20040, { parent: "g", avgCents: 20040, usualCents: 10040 }),
    node("b", 3, 20040, { parent: "g", avgCents: 20040, usualCents: 20040 }),
    node("c", 3, 29920, { parent: "g", avgCents: 29920, usualCents: 19920 }),
  ];

  it("rounds the rows of a group so they add up to the group total", () => {
    const shown = shownFigures(rows);
    const kids = ["a", "b", "c"].map((id) => shown.get(id));
    expect(kids.reduce((n, f) => n + (f?.valueCents ?? 0), 0)).toBe(shown.get("g")?.valueCents);
    expect(kids.reduce((n, f) => n + (f?.avgCents ?? 0), 0)).toBe(shown.get("g")?.avgCents);
    expect(kids.reduce((n, f) => n + (f?.usualCents ?? 0), 0)).toBe(shown.get("g")?.usualCents);
  });

  it("keeps a lone figure as plain whole dollars and null as null", () => {
    const shown = shownFigures([node("x", 0, 12350)]);
    expect(shown.get("x")).toEqual({ valueCents: 12400, avgCents: null, usualCents: null });
  });
});

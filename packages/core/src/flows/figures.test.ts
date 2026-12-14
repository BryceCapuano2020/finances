import { describe, expect, it } from "vitest";
import type { FlowNode } from "./cash-flow.ts";
import { flowFigures } from "./figures.ts";

const node = (over: Partial<FlowNode> & Pick<FlowNode, "id" | "kind" | "col">): FlowNode => ({
  label: over.id,
  valueCents: 0,
  projectedCents: 0,
  usualCents: null,
  avgCents: null,
  ...over,
});

const cat = (id: string, parent: string, value: number, avg: number | null, usual = avg) =>
  node({
    id: `cat:${id}`,
    kind: "category",
    col: 3,
    parent,
    valueCents: value,
    avgCents: avg,
    usualCents: usual,
    categoryId: id,
  });

const group = (name: string, value: number, avg: number | null, usual = avg) =>
  node({
    id: `group:${name}`,
    kind: "group",
    col: 2,
    valueCents: value,
    avgCents: avg,
    usualCents: usual,
  });

const food = [cat("a", "group:Food", 40633, 45099), cat("b", "group:Food", 32050, 26950)];
const nodes = [
  node({ id: "inc:pay", kind: "income", col: 0, valueCents: 640050 }),
  node({ id: "hub", kind: "hub", col: 1, valueCents: 72683 }),
  group("Food", 72683, 72049),
  ...food,
];

describe("flowFigures", () => {
  const { byId } = flowFigures(nodes, false);
  const at = (id: string) => byId.get(id);

  it("shows a group as the sum of its categories", () => {
    const kids = ["cat:a", "cat:b"].map((id) => at(id)?.valueCents ?? 0);
    expect(at("group:Food")?.valueCents).toBe((kids[0] ?? 0) + (kids[1] ?? 0));
  });

  it("adds the change of the categories up to the change of the group", () => {
    const change = (id: string) => at(id)?.changeCents ?? 0;
    expect(change("cat:a") + change("cat:b")).toBe(change("group:Food"));
  });

  it("compares a projected month with the average month", () => {
    const projected = flowFigures(nodes, true).byId;
    expect(projected.get("cat:a")?.compareCents).toBe(projected.get("cat:a")?.avgCents);
    const now = flowFigures(
      [...nodes.slice(0, 3), cat("a", "group:Food", 40633, 45099, 12700), food[1] as FlowNode],
      false,
    ).byId;
    expect(now.get("cat:a")?.compareCents).toBe(12700);
  });

  it("counts a category without history as all above average, so rows still add up", () => {
    const kids = [cat("a", "group:Transport", 45200, null), cat("b", "group:Transport", 300, 100)];
    const { byId: figures } = flowFigures([group("Transport", 45500, 100), ...kids], false);
    expect(figures.get("cat:a")?.changeCents).toBe(45200);
    expect(figures.get("group:Transport")?.changeCents).toBe(
      (figures.get("cat:a")?.changeCents ?? 0) + (figures.get("cat:b")?.changeCents ?? 0),
    );
  });

  it("states a net-in change in money-in terms", () => {
    const netIn = node({
      id: "in:shopping",
      kind: "netIn",
      col: 0,
      valueCents: 72500,
      avgCents: 8200,
      usualCents: 8200,
    });
    const figures = flowFigures([netIn, group("Food", 1000, null)], false).byId;
    expect(figures.get("in:shopping")?.valueCents).toBe(72500);
    expect(figures.get("in:shopping")?.changeCents).toBe(80700);
  });

  it("keeps every column adding up: money in, groups and saved", () => {
    const result = flowFigures(nodes, false);
    expect(result.spentCents).toBe(at("group:Food")?.valueCents);
    expect(result.incomeCents).toBe(at("inc:pay")?.valueCents);
    expect(at("hub")?.valueCents).toBe(result.incomeCents);
  });
});

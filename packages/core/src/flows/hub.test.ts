import { describe, expect, it } from "vitest";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";
import { withoutSingleHub } from "./hub.ts";

const categories = [
  category({ id: "pay", name: "Paychecks", group: "Income", kind: "income" }),
  category({ id: "side", name: "Side gigs", group: "Income", kind: "income" }),
  category({ id: "food", name: "Dining", group: "Food & Dining" }),
  category({ id: "home", name: "Rent", group: "Housing" }),
  category({ id: "trip", name: "Travel", group: "Travel" }),
];

const flowOf = (rows: ReturnType<typeof tx>[]) =>
  cashFlow(withSnapshot({ categories, transactions: rows }), "2026-12-01", "2026-12-31");

const one = [
  tx({ id: "p", categoryId: "pay", amountCents: 100_000 }),
  tx({ id: "f", categoryId: "food", amountCents: -20_000 }),
  tx({ id: "h", categoryId: "home", amountCents: -50_000 }),
];

describe("withoutSingleHub", () => {
  it("drops the hub and runs income to groups and Saved for one income node", () => {
    const { nodes, links } = withoutSingleHub(flowOf(one));
    expect(nodes.some((n) => n.kind === "hub")).toBe(false);
    expect(links.filter((l) => l.source === "inc:pay" || l.target === "inc:pay")).toEqual([
      { source: "inc:pay", target: "group:Housing", valueCents: 50_000 },
      { source: "inc:pay", target: "group:Food & Dining", valueCents: 20_000 },
      { source: "inc:pay", target: "saved", valueCents: 30_000 },
    ]);
    expect(links.some((l) => l.source === "hub" || l.target === "hub")).toBe(false);
  });

  it("keeps the group to category links", () => {
    const { links } = withoutSingleHub(flowOf(one));
    expect(links).toContainEqual({
      source: "group:Housing",
      target: "cat:home",
      valueCents: 50_000,
    });
  });

  it("keeps the hub for 2 or more income nodes", () => {
    const flow = flowOf([...one, tx({ id: "s", categoryId: "side", amountCents: 10_000 })]);
    expect(withoutSingleHub(flow)).toEqual({ nodes: flow.nodes, links: flow.links });
  });

  it("keeps the hub when a net-in row joins the one income node", () => {
    const flow = flowOf([...one, tx({ id: "r", categoryId: "trip", amountCents: 7_000 })]);
    expect(flow.nodes.some((n) => n.kind === "netIn")).toBe(true);
    expect(withoutSingleHub(flow).nodes.some((n) => n.kind === "hub")).toBe(true);
  });

  it("keeps the hub when there is no income node", () => {
    const flow = flowOf([tx({ id: "f", categoryId: "food", amountCents: -20_000 })]);
    expect(withoutSingleHub(flow).nodes.some((n) => n.kind === "hub")).toBe(true);
  });

  it("splits every source across the targets with exact sums on both sides", () => {
    const flow = flowOf([
      ...one,
      tx({ id: "r", categoryId: "food", amountCents: 3_333 }),
      tx({ id: "r2", categoryId: "home", amountCents: 7 }),
    ]);
    const { nodes, links } = withoutSingleHub(flow);
    for (const n of nodes.filter((x) => x.col === 0))
      expect(links.filter((l) => l.source === n.id).reduce((s, l) => s + l.valueCents, 0)).toBe(
        n.valueCents,
      );
    for (const n of nodes.filter((x) => x.kind === "group" || x.kind === "saved"))
      expect(
        links
          .filter((l) => l.target === n.id && nodes.find((x) => x.id === l.source)?.col === 0)
          .reduce((s, l) => s + l.valueCents, 0),
      ).toBe(n.valueCents);
  });

  it("sends a shortfall from savings to the groups too", () => {
    const flow = flowOf([
      tx({ id: "p", categoryId: "pay", amountCents: 10_000 }),
      tx({ id: "f", categoryId: "food", amountCents: -25_000 }),
    ]);
    const { links } = withoutSingleHub(flow);
    expect(links.filter((l) => l.source === "inc:pay")).toEqual([
      { source: "inc:pay", target: "group:Food & Dining", valueCents: 10_000 },
    ]);
    expect(links.filter((l) => l.source === "fromSavings")).toEqual([
      { source: "fromSavings", target: "group:Food & Dining", valueCents: 15_000 },
    ]);
  });
});

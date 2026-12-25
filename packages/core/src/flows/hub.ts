import type { CashFlow, FlowLink, FlowNode } from "./cash-flow.ts";

type View = Pick<CashFlow, "nodes" | "links">;

const isSource = (n: FlowNode): boolean => n.col === 0;
const isTarget = (n: FlowNode): boolean => n.kind === "group" || n.kind === "saved";

/**
 * Walks sources and targets in order and hands each target the next dollars of the current
 * source. Both sides add up exactly, and ribbons never cross.
 */
const fill = (
  sources: { id: string; cents: number }[],
  targets: { id: string; cents: number }[],
): FlowLink[] => {
  const links: FlowLink[] = [];
  const left = targets.map((t) => t.cents);
  let t = 0;
  for (const s of sources) {
    let rest = s.cents;
    while (rest > 0 && t < targets.length) {
      const target = targets[t];
      const room = left[t] ?? 0;
      if (!target || room <= 0) {
        t += 1;
        continue;
      }
      const cents = Math.min(rest, room);
      links.push({ source: s.id, target: target.id, valueCents: cents });
      rest -= cents;
      left[t] = room - cents;
    }
  }
  return links;
};

/** Links run from the left-hand nodes straight to the groups and Saved. */
export const withoutHub = ({ nodes, links }: View): View => {
  if (!nodes.some((n) => n.kind === "hub")) return { nodes, links };
  const sources = nodes.filter(isSource).map((n) => ({ id: n.id, cents: n.valueCents }));
  const targets = nodes.filter(isTarget).map((n) => ({ id: n.id, cents: n.valueCents }));
  const rest = links.filter((l) => l.source !== "hub" && l.target !== "hub");
  return {
    nodes: nodes.filter((n) => n.kind !== "hub"),
    links: [...fill(sources, targets), ...rest],
  };
};

/**
 * Money in is a hub only when it joins two or more income nodes: paychecks or net-in rows. With exactly one the hub says nothing, so it goes.
 */
export const withoutSingleHub = ({ nodes, links }: View): View =>
  nodes.filter((n) => (n.kind === "income" || n.kind === "netIn") && n.valueCents > 0).length === 1
    ? withoutHub({ nodes, links })
    : { nodes, links };

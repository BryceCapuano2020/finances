import type { FlowLink, FlowNode } from "./cashflow.ts";

export type Level = "groups" | "categories";

export const visibleFlow = (
  flow: { nodes: FlowNode[]; links: FlowLink[] },
  level: Level,
  open: ReadonlySet<string>,
): { nodes: FlowNode[]; links: FlowLink[] } => {
  const shown = (n: FlowNode) => n.col < 3 || level === "categories" || open.has(n.parent ?? "");
  const nodes = flow.nodes.filter(shown);
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, links: flow.links.filter((l) => ids.has(l.source) && ids.has(l.target)) };
};

export const traceSet = (links: FlowLink[], id: string): Set<string> => {
  const set = new Set([id]);
  const walk = (from: "source" | "target", to: "source" | "target") => {
    const queue = [id];
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      for (const l of links) {
        if (l[to] === next && !set.has(l[from])) {
          set.add(l[from]);
          queue.push(l[from]);
        }
      }
    }
  };
  walk("source", "target");
  walk("target", "source");
  return set;
};

const MIN_CHANGE_CENTS = 1000;
const MIN_CHANGE_SHARE = 0.05;

export const changeTone = (cents: number, usual: number | null): "over" | "under" | null => {
  if (usual === null) return null;
  const change = cents - usual;
  if (Math.abs(change) < Math.max(MIN_CHANGE_CENTS, usual * MIN_CHANGE_SHARE)) return null;
  return change > 0 ? "over" : "under";
};

interface Dated {
  date: string;
  amountCents: number;
}

const newest = (a: Dated, b: Dated) => b.date.localeCompare(a.date);

export const activitySorts = {
  newest,
  oldest: (a: Dated, b: Dated) => a.date.localeCompare(b.date),
  biggest: (a: Dated, b: Dated) =>
    Math.abs(b.amountCents) - Math.abs(a.amountCents) || newest(a, b),
  smallest: (a: Dated, b: Dated) =>
    Math.abs(a.amountCents) - Math.abs(b.amountCents) || newest(a, b),
};

export const SORT_LABELS: Record<keyof typeof activitySorts, string> = {
  newest: "Newest",
  oldest: "Oldest",
  biggest: "Biggest",
  smallest: "Smallest",
};

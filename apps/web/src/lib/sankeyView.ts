import { formatCents, roundedToDollars, vsAverageCents } from "@finances/core";
import type { FlowLink, FlowNode } from "./cashflow.ts";

export const visibleFlow = (
  flow: { nodes: FlowNode[]; links: FlowLink[] },
  open: ReadonlySet<string>,
): { nodes: FlowNode[]; links: FlowLink[] } => {
  const shown = (n: FlowNode) => n.col < 3 || open.has(n.parent ?? "");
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

export const changeCents = (n: FlowNode): number | null => {
  if (n.usualCents === null) return null;
  return vsAverageCents(n.kind === "netIn" ? -n.valueCents : n.valueCents, n.usualCents);
};

export const tableOrder = (nodes: FlowNode[]): FlowNode[] => {
  const left = nodes.filter((n) => n.col === 0);
  const groups = nodes.filter((n) => n.kind === "group");
  const children = (g: FlowNode) => nodes.filter((n) => n.parent === g.id);
  return [
    ...left,
    ...groups.flatMap((g) => [g, ...children(g)]),
    ...nodes.filter((n) => n.kind === "saved"),
  ];
};

const SLIDER_STEP_DOLLARS = 10;
const SLIDER_MIN_DOLLARS = 100;

export const sliderMaxDollars = (usualCents: number | null, baseNetCents: number): number =>
  Math.max(
    SLIDER_MIN_DOLLARS,
    Math.ceil(
      Math.max((usualCents ?? 0) * 2, Math.abs(baseNetCents) * 1.5) / 100 / SLIDER_STEP_DOLLARS,
    ) * SLIDER_STEP_DOLLARS,
  );

export const ellipsize = (text: string, maxChars: number): string =>
  text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}\u2026`;

export const signedCents = (cents: number): string =>
  cents > 0 ? `+${formatCents(cents)}` : cents < 0 ? `−${formatCents(-cents)}` : formatCents(0);

export interface ShownFigures {
  valueCents: number;
  avgCents: number | null;
  usualCents: number | null;
}

const wholeDollars = (cents: number): number => Math.round(cents / 100) * 100;

export const shownFigures = (nodes: FlowNode[]): Map<string, ShownFigures> => {
  const shown = new Map<string, ShownFigures>(
    nodes.map((n) => [
      n.id,
      {
        valueCents: wholeDollars(n.valueCents),
        avgCents: n.avgCents === null ? null : wholeDollars(n.avgCents),
        usualCents: n.usualCents === null ? null : wholeDollars(n.usualCents),
      },
    ]),
  );
  for (const parent of nodes.filter((n) => n.kind === "group")) {
    const kids = nodes.filter((n) => n.parent === parent.id);
    for (const field of ["valueCents", "avgCents", "usualCents"] as const) {
      const have = kids.filter((k) => k[field] !== null);
      const rounded = roundedToDollars(have.map((k) => k[field] ?? 0));
      have.forEach((k, i) => {
        const figures = shown.get(k.id);
        if (figures) figures[field] = rounded[i] ?? 0;
      });
    }
  }
  return shown;
};

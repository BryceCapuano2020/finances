import { changeTone, type PeriodKind } from "@finances/core";
import type { FlowLink, FlowNode } from "./cashflow.ts";
import { formatSigned } from "./format.ts";

export const visibleFlow = <N extends FlowNode, L extends FlowLink>(
  flow: { nodes: N[]; links: L[] },
  open: ReadonlySet<string>,
): { nodes: N[]; links: L[] } => {
  const shown = (n: FlowNode) => n.col < 3 || open.has(n.parent ?? "");
  const nodes = flow.nodes.filter(shown);
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, links: flow.links.filter((l) => ids.has(l.source) && ids.has(l.target)) };
};

export const linkKey = (l: FlowLink): string => `${l.source}>${l.target}`;

export const pathKeys = (nodes: FlowNode[], links: FlowLink[], id: string): Set<string> => {
  const parent = nodes.find((n) => n.id === id)?.parent;
  return new Set(
    links
      .filter((l) => l.source === id || l.target === id || (parent && l.target === parent))
      .map(linkKey),
  );
};

export const avgLabel = (kind: PeriodKind): string => `Avg ${kind}`;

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

export const nodeTone = (n: FlowNode, projected: boolean): "over" | "under" | null => {
  const basis = projected ? n.avgCents : n.usualCents;
  return changeTone(n.kind === "netIn" ? -n.valueCents : n.valueCents, basis);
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

const breakWord = (word: string, fit: number): string[] =>
  word.length <= fit
    ? [word]
    : [`${word.slice(0, fit - 1)}-`, ...breakWord(word.slice(fit - 1), fit)];

export const wrapName = (name: string, fit: number, maxLines: number): string[] => {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= fit)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(...breakWord(word, Math.max(fit, 3)));
  }
  return lines.slice(0, maxLines);
};

export const signedCents = (cents: number): string => formatSigned(cents);

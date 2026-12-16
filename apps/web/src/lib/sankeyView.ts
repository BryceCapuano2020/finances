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

export type Measure = (text: string) => number;

const fitPx = (text: string, room: number, measure: Measure): string => {
  let out = text;
  while (out.length > 1 && measure(`${out}\u2026`) > room) out = out.slice(0, -1).trimEnd();
  return measure(text) <= room ? text : `${out}\u2026`;
};

export const wrapName = (name: string, room: number, measure: Measure, maxLines: number) => {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= room)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const shown = lines.slice(0, maxLines);
  const clipped = lines.length > maxLines;
  return shown.map((line, i) =>
    i === shown.length - 1 && clipped
      ? fitPx(`${line}\u2026`, room, measure)
      : fitPx(line, room, measure),
  );
};

export const widestWord = (text: string, measure: Measure): number =>
  Math.max(0, ...text.split(" ").map(measure));

const shareOut = (wanted: number[], available: number): number[] => {
  const total = wanted.reduce((sum, n) => sum + n, 0);
  if (total >= available) return wanted.map((n) => (n / total) * available);
  const extra = (available - total) / wanted.length;
  return wanted.map((n) => n + extra);
};

export const columnSpans = (needs: number[], available: number, cap: number): number[] => {
  const long = needs.map((n) => n > cap);
  const normalTotal = needs.reduce((sum, n, i) => sum + (long[i] ? 0 : n), 0);
  const longCount = long.filter(Boolean).length;
  if (longCount === 0 || normalTotal >= available)
    return shareOut(
      needs.map((n) => Math.min(n, cap)),
      available,
    );
  const left = (available - normalTotal) / longCount;
  return needs.map((n, i) => (long[i] ? left : n));
};

export const signedCents = (cents: number): string => formatSigned(cents);

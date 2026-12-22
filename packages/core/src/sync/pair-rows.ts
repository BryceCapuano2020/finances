import type { MatchableRow } from "./types.ts";
import { looselySame } from "./words.ts";

export const DEFAULT_WINDOW_DAYS = 3;
export const MAX_WINDOW_DAYS = 7;

export type PairConfidence = "sure" | "likely" | "tied";

export interface RowPairing {
  left: MatchableRow;
  right: MatchableRow;
  days: number;
  confidence: PairConfidence;
  tied_with: string[];
}

export interface Pairings {
  pairs: RowPairing[];
  only_left: MatchableRow[];
  only_right: MatchableRow[];
  tied_left: MatchableRow[];
  tied_right: MatchableRow[];
}

interface Node {
  row: MatchableRow;
  left: boolean;
  at: number;
}

interface Best {
  n: number;
  cost: number;
  ways: number;
  pairs: [MatchableRow, MatchableRow, number][];
}

const DAY = 86_400_000;
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;
const text = (r: MatchableRow) => `${r.merchant} ${r.raw_description}`;
const better = (a: Best, b: Best) => a.n > b.n || (a.n === b.n && a.cost < b.cost);
const NAME_STEP = 1;
const DAY_STEP = 1000;
const same = (a: Best, b: Best) => a.n === b.n && a.cost === b.cost;

const components = (left: MatchableRow[], right: MatchableRow[], window: number) => {
  const nodes: Node[] = [
    ...left.map((row) => ({ row, left: true, at: dayOf(row.date) })),
    ...right.map((row) => ({ row, left: false, at: dayOf(row.date) })),
  ].sort((a, b) => a.at - b.at || a.row.id.localeCompare(b.row.id));
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => {
    const up = parent[i] as number;
    if (up === i) return i;
    const root = find(up);
    parent[i] = root;
    return root;
  };
  nodes.forEach((a, i) => {
    for (let k = i + 1; k < nodes.length; k++) {
      const b = nodes[k] as Node;
      if (b.at - a.at > window) break;
      if (a.left !== b.left) parent[find(i)] = find(k);
    }
  });
  const groups = new Map<number, Node[]>();
  nodes.forEach((n, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), n]);
  });
  return [...groups.values()].map((g) => ({
    left: g.filter((n) => n.left).map((n) => n.row),
    right: g.filter((n) => !n.left).map((n) => n.row),
  }));
};

const empty: Best = { n: 0, cost: 0, ways: 1, pairs: [] };

const assign = (left: MatchableRow[], right: MatchableRow[], window: number): Best => {
  const table: Best[][] = Array.from({ length: left.length + 1 }, () =>
    Array.from({ length: right.length + 1 }, () => empty),
  );
  const at = (i: number, k: number) => (table[i] as Best[])[k] as Best;
  for (let i = left.length - 1; i >= 0; i--)
    for (let k = right.length - 1; k >= 0; k--) {
      const l = left[i] as MatchableRow;
      const r = right[k] as MatchableRow;
      const gap = Math.abs(dayOf(l.date) - dayOf(r.date));
      const skipLeft = at(i + 1, k);
      const skipRight = at(i, k + 1);
      const both = at(i + 1, k + 1);
      const take: Best | null =
        gap <= window
          ? {
              n: both.n + 1,
              cost: both.cost + gap * DAY_STEP + (looselySame(text(l), text(r)) ? 0 : NAME_STEP),
              ways: both.ways,
              pairs: [[l, r, gap], ...both.pairs],
            }
          : null;
      const options = [skipLeft, skipRight, ...(take ? [take] : [])];
      const top = options.reduce((a, b) => (better(b, a) ? b : a));
      const skips = [skipLeft, skipRight].filter((o) => same(o, top));
      const skipWays =
        skips.length === 2 && same(both, top)
          ? skipLeft.ways + skipRight.ways - both.ways
          : skips.reduce((sum, o) => sum + o.ways, 0);
      const takeWays = take && same(take, top) ? take.ways : 0;
      (table[i] as Best[])[k] = { ...top, ways: skipWays + takeWays };
    }
  return at(0, 0);
};

export const pairRows = (
  left: MatchableRow[],
  right: MatchableRow[],
  windowDays = DEFAULT_WINDOW_DAYS,
): Pairings => {
  const window = Math.min(Math.max(windowDays, 0), MAX_WINDOW_DAYS);
  const byAmount = new Map<number, { left: MatchableRow[]; right: MatchableRow[] }>();
  for (const [side, rows] of [
    ["left", left],
    ["right", right],
  ] as const)
    for (const r of rows) {
      const group = byAmount.get(r.amount_cents) ?? { left: [], right: [] };
      group[side].push(r);
      byAmount.set(r.amount_cents, group);
    }
  const out: Pairings = { pairs: [], only_left: [], only_right: [], tied_left: [], tied_right: [] };
  for (const group of byAmount.values())
    for (const part of components(group.left, group.right, window)) {
      if (!part.left.length || !part.right.length) {
        out.only_left.push(...part.left);
        out.only_right.push(...part.right);
        continue;
      }
      const solved = assign(part.left, part.right, window);
      const tied = solved.ways > 1;
      const used = new Set(solved.pairs.flatMap(([l, r]) => [l.id, r.id]));
      const everyone = [...part.left, ...part.right].map((r) => r.id);
      out.pairs.push(
        ...solved.pairs.map(([l, r, days]) => ({
          left: l,
          right: r,
          days,
          tied_with: tied ? everyone.filter((id) => id !== l.id && id !== r.id) : [],
          confidence: tied
            ? ("tied" as const)
            : looselySame(text(l), text(r))
              ? ("sure" as const)
              : ("likely" as const),
        })),
      );
      const [spareLeft, spareRight] = tied
        ? [out.tied_left, out.tied_right]
        : [out.only_left, out.only_right];
      spareLeft.push(...part.left.filter((r) => !used.has(r.id)));
      spareRight.push(...part.right.filter((r) => !used.has(r.id)));
    }
  out.pairs.sort(
    (a, b) => a.left.date.localeCompare(b.left.date) || a.left.id.localeCompare(b.left.id),
  );
  return out;
};

import { apportionShown, sumCents } from "../views/rounding.ts";

/** How many categories the Breakdown names before the rest fold into Other. */
export const BREAKDOWN_SIZE = 5;

export interface BreakdownSplit {
  /** The named rows, in the order given. */
  top: number[];
  /** The Other row, or null when nothing folds into it. */
  other: number | null;
  /** The rows inside Other, in the order given. */
  inside: number[];
}

/**
 * Shown amounts for category totals ranked largest first. The named rows and Other add up to the
 * shown total, and the rows inside Other add up to Other. The Breakdown and Group by Category both
 * use this, so a heading always equals its slice.
 */
export interface Ranked {
  cents: number;
  name: string;
  id: string;
}

export const bySpend = (a: Ranked, b: Ranked): number =>
  b.cents - a.cents || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

export const splitBreakdown = (ranked: number[], whole: boolean): BreakdownSplit => {
  const named = ranked.slice(0, BREAKDOWN_SIZE);
  const rest = ranked.slice(BREAKDOWN_SIZE);
  const level = apportionShown([...named, ...(rest.length ? [sumCents(rest)] : [])], whole);
  if (rest.length === 0) return { top: level, other: null, inside: [] };
  const other = level[named.length] ?? 0;
  return {
    top: level.slice(0, named.length),
    other,
    inside: apportionShown(rest, whole, other),
  };
};

import { fraction, peakCents } from "../chart.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { apportionSigned, shownCents, sumCents, type ViewOptions } from "../views/rounding.ts";
import { flexibleSpentCents } from "./averages.ts";
import { budgetFor } from "./for-month.ts";
import { isMeaningfulGap } from "./gap-band.ts";
import { countedIn, expenseTransactions, spendingRowsIn, spentCents } from "./spend.ts";

const BREAKDOWN_SIZE = 5;

export interface BreakdownSlice {
  categoryId: string | null;
  name: string;
  group: string;
  cents: number;
  inside?: BreakdownSlice[];
  rows?: Transaction[];
}

export interface BarSlice extends BreakdownSlice {
  fill: number;
  rank: number;
  inside?: BarSlice[];
}

export interface HeroFigures {
  spentCents: number;
  usualToDateCents: number;
  usualTotalCents: number;
  deltaCents: number;
  flexPlanCents: number;
  flexLeftCents: number;
  daysLeft: number;
  projectedCents: number;
  breakdown: BreakdownSlice[];
}

const dayOf = (date: IsoDate): number => Number(date.slice(8, 10));

const clampToMonth = (today: IsoDate, month: IsoMonth): IsoDate => {
  if (monthOf(today) > month) return monthEnd(month);
  if (monthOf(today) < month) return `${month}-01`;
  return today;
};

const withBars = (slices: BreakdownSlice[], peak: number): BarSlice[] => {
  const bySize = [...slices].sort((a, b) => b.cents - a.cents);
  return slices.map((slice) => {
    const { inside, ...rest } = slice;
    return {
      ...rest,
      fill: fraction(slice.cents, peak),
      rank: bySize.indexOf(slice),
      ...(inside ? { inside: withBars(inside, peak) } : {}),
    };
  });
};

const breakdownOf = (
  counted: Transaction[],
  categories: Category[],
  whole = false,
): BreakdownSlice[] => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, number>();
  for (const t of counted) {
    const id = byId.has(t.categoryId ?? "") ? (t.categoryId ?? "") : "";
    totals.set(id, (totals.get(id) ?? 0) + -t.amountCents);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const slice = ([id]: [string, number], cents: number): BreakdownSlice => ({
    categoryId: id,
    name: byId.get(id)?.name ?? "Uncategorized",
    group: byId.get(id)?.group ?? "",
    cents,
    ...(byId.has(id) ? {} : { rows: counted.filter((t) => !byId.has(t.categoryId ?? "")) }),
  });
  const topRanked = ranked.slice(0, BREAKDOWN_SIZE);
  const insideRanked = ranked.slice(BREAKDOWN_SIZE);
  const rest = sumCents(insideRanked.map(([, cents]) => cents));
  // Top rows and Other add up to the total, and the rows inside Other add up to Other.
  const level = apportionSigned(
    [...topRanked.map(([, c]) => c), ...(insideRanked.length ? [rest] : [])],
    whole,
  );
  const top = topRanked.map((entry, i) => slice(entry, level[i] ?? 0));
  if (insideRanked.length === 0) return top;
  const otherCents = level[topRanked.length] ?? 0;
  const inner = apportionSigned(
    insideRanked.map(([, c]) => c),
    whole,
    otherCents,
  );
  const inside = insideRanked.map((entry, i) => slice(entry, inner[i] ?? 0));
  return [
    ...top,
    {
      categoryId: null,
      name: "Other",
      group: "Other",
      cents: otherCents,
      inside,
    },
  ];
};

export interface PeriodBreakdown {
  slices: BarSlice[];
  totalCents: number;
}

export const breakdownView = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  { whole = true }: ViewOptions = {},
): PeriodBreakdown => {
  const rows = spendingRowsIn(snapshot, from, to);
  const slices = breakdownOf(rows, snapshot.categories, whole);
  return {
    slices: withBars(slices, peakCents(slices.map((s) => s.cents))),
    totalCents: shownCents(spentCents(rows), whole),
  };
};

export const periodBreakdown = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  options?: ViewOptions,
): BreakdownSlice[] => breakdownView(snapshot, from, to, options).slices;

export interface FlexBudget {
  planCents: number;
  leftCents: number;
  usedFraction: number;
}

export const flexBudget = (snapshot: Snapshot, month: IsoMonth): FlexBudget => {
  const flexible = new Set(
    snapshot.categories.filter((c) => c.variability === "flexible").map((c) => c.id),
  );
  const lines = budgetFor(snapshot, month).filter((l) => flexible.has(l.categoryId));
  const budget = lines.reduce((sum, l) => sum + l.plannedCents + l.rolloverCents, 0);
  // The same function as the Flexible spent headline, so Plan left and the headline agree.
  const spent = flexibleSpentCents(snapshot, month);
  return {
    planCents: budget,
    leftCents: budget - spent,
    usedFraction: budget <= 0 ? 0 : Math.min(1, Math.max(0, spent / budget)),
  };
};

const heroCache = new WeakMap<Snapshot, Map<string, HeroFigures>>();

// The spending room, the strip and the room figures all ask for the same month
// on the same snapshot, and each ask replays the usual curve. Derive it once.
export const heroFigures = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): HeroFigures => {
  const known = heroCache.get(snapshot) ?? new Map<string, HeroFigures>();
  heroCache.set(snapshot, known);
  const key = `${month}|${today}`;
  const hit = known.get(key);
  if (hit) return hit;
  const figures = deriveHeroFigures(snapshot, month, today);
  known.set(key, figures);
  return figures;
};

const deriveHeroFigures = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): HeroFigures => {
  const past = monthOf(today) > month;
  const day = clampToMonth(today, month);
  const usual = comparePeriod(snapshot, periodOf("month", day), day, "usual");
  const counted = countedIn(expenseTransactions(snapshot, true), month);
  const spent = spentCents(counted);
  const usualTotalCents = usual.referenceTotalCents;
  const usualToDate = past ? usualTotalCents : usual.referenceToDateCents;
  const flex = flexBudget(snapshot, month);
  const length = dayOf(monthEnd(month));
  const daysLeft = past ? 0 : length - (monthOf(today) < month ? 0 : dayOf(today));
  const ahead = Math.max(0, usualTotalCents - usualToDate);
  return {
    spentCents: spent,
    usualToDateCents: usualToDate,
    usualTotalCents,
    deltaCents: spent - usualToDate,
    flexPlanCents: flex.planCents,
    flexLeftCents: flex.leftCents,
    daysLeft,
    projectedCents: past ? spent : spent + ahead,
    breakdown: breakdownOf(counted, snapshot.categories),
  };
};

export interface ChangeChip {
  arrow: "down" | "up";
  cents: number;
  tone: "pos" | "neutral";
}

export const changeChip = (deltaCents: number, usualCents?: number): ChangeChip | null =>
  shownCents(deltaCents) === 0
    ? null
    : {
        arrow: deltaCents < 0 ? "down" : "up",
        cents: Math.abs(deltaCents),
        tone:
          usualCents !== undefined && !isMeaningfulGap(deltaCents, usualCents)
            ? "neutral"
            : deltaCents < 0
              ? "pos"
              : "neutral",
      };

export const landedCurve = (curve: number[], endCents: number): number[] => {
  const steps = Math.max(1, curve.length - 1);
  const off = endCents - (curve.at(-1) ?? 0);
  return curve.map((cents, i) => cents + Math.round((off * i) / steps));
};

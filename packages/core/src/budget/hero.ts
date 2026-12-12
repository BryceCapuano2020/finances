import { monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { budgetFor } from "./for-month.ts";
import { categoryNormals } from "./normals.ts";
import { spendingPace } from "./pace.ts";
import { countedIn, expenseTransactions, spentCents } from "./spend.ts";

const BREAKDOWN_SIZE = 5;

export interface BreakdownSlice {
  categoryId: string | null;
  name: string;
  group: string;
  cents: number;
}

export interface HeroFigures {
  spentCents: number;
  usualToDateCents: number;
  usualTotalCents: number;
  deltaCents: number;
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

const spentIn = (counted: Transaction[], categoryId: string): number =>
  spentCents(counted.filter((t) => t.categoryId === categoryId));

const breakdownOf = (counted: Transaction[], categories: Category[]): BreakdownSlice[] => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, number>();
  for (const t of counted) {
    const id = t.categoryId ?? "";
    totals.set(id, (totals.get(id) ?? 0) + -t.amountCents);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, BREAKDOWN_SIZE).map(([id, cents]) => ({
    categoryId: id,
    name: byId.get(id)?.name ?? id,
    group: byId.get(id)?.group ?? "",
    cents,
  }));
  const rest = ranked.slice(BREAKDOWN_SIZE).reduce((total, [, cents]) => total + cents, 0);
  const other = { categoryId: null, name: "Other", group: "Other", cents: rest };
  return ranked.length > BREAKDOWN_SIZE ? [...top, other] : top;
};

export const heroFigures = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): HeroFigures => {
  const past = monthOf(today) > month;
  const day = clampToMonth(today, month);
  const pace = spendingPace(snapshot, day);
  const counted = countedIn(snapshot, expenseTransactions(snapshot), month);
  const spent = spentCents(counted);
  const usualTotalCents = pace.average.at(-1) ?? 0;
  const usualToDate = past ? usualTotalCents : (pace.average[dayOf(day)] ?? 0);
  const length = dayOf(monthEnd(month));
  const daysLeft = past ? 0 : length - (monthOf(today) < month ? 0 : dayOf(today));
  const variability = new Map(snapshot.categories.map((c) => [c.id, c.variability]));
  const flexLeftCents = budgetFor(snapshot, month)
    .filter((l) => variability.get(l.categoryId) === "flexible")
    .reduce(
      (total, l) =>
        total + Math.max(0, l.plannedCents + l.rolloverCents - spentIn(counted, l.categoryId)),
      0,
    );
  const ahead = categoryNormals(snapshot, month).reduce((total, n) => {
    const kind = variability.get(n.categoryId);
    if (kind === "flexible") return total + Math.round((n.normalCents * daysLeft) / length);
    if (kind === "fixed" && spentIn(counted, n.categoryId) === 0) return total + n.normalCents;
    return total;
  }, 0);
  return {
    spentCents: spent,
    usualToDateCents: usualToDate,
    usualTotalCents,
    deltaCents: spent - usualToDate,
    flexLeftCents,
    daysLeft,
    projectedCents: past ? spent : spent + ahead,
    breakdown: breakdownOf(counted, snapshot.categories),
  };
};

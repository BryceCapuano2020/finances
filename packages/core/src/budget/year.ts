import { addDays, addMonths, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { flexibleShownCents } from "../views/plan.ts";
import {
  apportionShown,
  shownCents,
  sumCents,
  totalShownCents,
  type ViewOptions,
} from "../views/rounding.ts";
import { flexibleAverage, flexibleSpentCents } from "./averages.ts";
import { includedFlexible } from "./flexible.ts";
import { type BreakdownSlice, breakdownView } from "./hero.ts";
import { monthSpendByCategory } from "./older.ts";
import { firstLoadedMonth } from "./older-range.ts";
import { median } from "./stats.ts";

const TOP_CHANGES = 5;
const GRACE_DAYS = 14;
const NORMAL_MONTHS = 6;
const EXACT = { whole: false };

export interface YearMonth {
  month: IsoMonth;
  cents: number;
}

export interface YearChange {
  name: string;
  cents: number;
  deltaCents: number;
  arrow: "up" | "down";
  chipCents: number;
}

export interface YearView {
  months: YearMonth[];
  totalCents: number;
  avgCents: number;
  avgKnown: boolean;
  dataFrom: IsoMonth;
  changes: YearChange[];
}

const averageMonthOf = (year: number, today: IsoDate, selected?: IsoMonth): IsoMonth =>
  selected?.startsWith(String(year))
    ? selected
    : monthOf(today).startsWith(String(year))
      ? monthOf(today)
      : `${year}-12`;

const monthsOf = (snapshot: Snapshot, year: number, today: IsoDate): YearMonth[] => {
  const now = monthOf(today);
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, cents: month > now ? 0 : flexibleSpentCents(snapshot, month) };
  });
};

const priorYear = (date: IsoDate): IsoDate =>
  date.slice(5) === "02-29"
    ? `${Number(date.slice(0, 4)) - 1}-02-28`
    : `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;

const lastYearSpan = (year: number, today: IsoDate) => {
  const to = today < `${year}-12-31` && today.startsWith(String(year)) ? today : `${year}-12-31`;
  return { from: `${year}-01-01`, to, priorFrom: `${year - 1}-01-01`, priorTo: priorYear(to) };
};

const priorYearCovered = (snapshot: Snapshot, year: number, historyFrom?: IsoDate): boolean => {
  const limit = addDays(`${year - 1}-01-01`, GRACE_DAYS);
  // With older totals the history goes back past the loaded window.
  if (snapshot.older) return snapshot.older.firstDate <= limit;
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  return (
    first !== undefined && first <= limit && (historyFrom === undefined || historyFrom <= limit)
  );
};

// The usual month is each category's median over the six months before, added up. When those
// months are older than the loaded rows, take the same medians from the monthly totals.
const usualMonthCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  historyFrom?: IsoDate,
): number | null => {
  const flexible = includedFlexible(snapshot);
  const first = firstLoadedMonth(flexible) ?? month;
  const months = Array.from({ length: NORMAL_MONTHS }, (_, i) =>
    addMonths(month, i - NORMAL_MONTHS),
  ).filter((m) => m >= first && m < monthOf(today));
  const loadedFrom = monthOf(flexible.older?.before ?? "");
  if (months.length === 0) return null;
  if (!months.some((m) => m < loadedFrom))
    return flexibleAverage(snapshot, month, today, historyFrom).monthCents;
  const spent = months.map((m) => monthSpendByCategory(flexible, m, true));
  const known = new Set(flexible.categories.map((c) => c.id));
  const byCategory = new Map<string, number[]>();
  spent.forEach((totals, i) => {
    for (const [id, cents] of totals) {
      const key = known.has(id) ? id : "";
      const values = byCategory.get(key) ?? months.map(() => 0);
      values[i] = (values[i] ?? 0) + cents;
      byCategory.set(key, values);
    }
  });
  return [...byCategory.values()].reduce((sum, values) => sum + median(values), 0);
};

// Other holds different categories each year, so open it and compare category by category.
const categoriesIn = (slices: BreakdownSlice[]): BreakdownSlice[] =>
  slices.flatMap((s) => s.inside ?? [s]);
const changesOf = (
  now: BreakdownSlice[],
  before: BreakdownSlice[],
  whole: boolean,
): YearChange[] => {
  if (before.length === 0) return [];
  const prior = new Map(categoriesIn(before).map((s) => [s.categoryId, s.cents]));
  return categoriesIn(now)
    .map((s) => {
      const deltaCents = s.cents - (prior.get(s.categoryId) ?? 0);
      const fell = deltaCents < 0 !== shownCents(s.cents, whole) < 0;
      return {
        name: s.name,
        cents: s.cents,
        deltaCents,
        arrow: fell ? ("down" as const) : ("up" as const),
        chipCents: Math.abs(deltaCents),
      };
    })
    .filter((c) => Math.round(c.chipCents / 100) > 0)
    .sort((a, b) => b.chipCents - a.chipCents)
    .slice(0, TOP_CHANGES);
};

const yearChanges = (
  snapshot: Snapshot,
  year: number,
  today: IsoDate,
  historyFrom: IsoDate | undefined,
  whole: boolean,
): YearChange[] => {
  if (!priorYearCovered(snapshot, year, historyFrom)) return [];
  const span = lastYearSpan(year, today);
  return changesOf(
    breakdownView(snapshot, span.from, span.to, EXACT).slices,
    breakdownView(snapshot, span.priorFrom, span.priorTo, EXACT).slices,
    whole,
  );
};

// The month today is in shows Budget's figure. The others take up the difference, so the year
// still adds up to its once-rounded total.
const shownMonths = (
  snapshot: Snapshot,
  months: YearMonth[],
  today: IsoDate,
  whole: boolean,
): YearMonth[] => {
  const now = months.find((m) => m.month === monthOf(today));
  const pinned = now ? flexibleShownCents(snapshot, now.month, { whole }) : 0;
  const rest = months.filter((m) => m !== now && m.cents !== 0);
  const exact = months.map((m) => m.cents);
  const shown = apportionShown(
    rest.map((m) => m.cents),
    whole,
    totalShownCents(exact, whole) - pinned,
  );
  return months.map((m) => ({
    month: m.month,
    cents: m === now ? pinned : (shown[rest.indexOf(m)] ?? 0),
  }));
};

export const yearSpentCents = (
  snapshot: Snapshot,
  year: number,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): number =>
  sumCents(
    shownMonths(snapshot, monthsOf(snapshot, year, today), today, whole).map((m) => m.cents),
  );

export const yearView = (
  snapshot: Snapshot,
  year: number,
  today: IsoDate,
  historyFrom?: IsoDate,
  selected?: IsoMonth,
  { whole = false }: { whole?: boolean } = {},
): YearView => {
  const months = shownMonths(snapshot, monthsOf(snapshot, year, today), today, whole);
  const avg = usualMonthCents(snapshot, averageMonthOf(year, today, selected), today, historyFrom);
  return {
    months,
    totalCents: months.reduce((sum, m) => sum + m.cents, 0),
    avgCents: avg ?? 0,
    avgKnown: avg !== null,
    dataFrom: firstLoadedMonth(snapshot) ?? monthOf(today),
    changes: yearChanges(snapshot, year, today, historyFrom, whole),
  };
};

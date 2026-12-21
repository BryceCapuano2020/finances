import { type CategoryAverage, categoryAverages, flexibleAverage } from "../budget/averages.ts";
import { billRows } from "../budget/bills.ts";
import { budgetFor } from "../budget/for-month.ts";
import { type PlanFigure, planFigure } from "../budget/plan-figures.ts";
import { countedSpending, UNCATEGORIZED } from "../budget/spend.ts";
import { fraction } from "../chart.ts";
import type { Category, IsoDate, IsoMonth, Snapshot, Variability } from "../domain.ts";
import { apportionShown, differenceCents, shownCents, type ViewOptions } from "./rounding.ts";

export const UNCATEGORIZED_ROW = "uncategorized";

export interface PlanRowView {
  id: string;
  name: string;
  planCents: number;
  rolloverCents: number;
  spentCents: number;
  leftCents: number;
  overCents: number;
  unplanned: boolean;
  editPlanCents: number;
  bar: PlanFigure | null;
  avgBar: AvgBar | null;
  hidden?: true;
  avgMonthCents?: number;
  avgToDateCents?: number;
  vsAvgCents?: number;
}

export interface AvgBar {
  fill: number;
  tick: number;
}

export interface SectionAverages {
  spentCents: number;
  avgMonthCents: number;
  avgToDateCents: number;
}

export interface FlexibleTile extends SectionAverages {
  vsAvgCents: number;
}

export interface PlanSectionView {
  key: SectionKey;
  label: string;
  rows: PlanRowView[];
  plannedCents: number;
  spentCents: number;
  leftCents: number;
  avg?: SectionAverages;
}

export interface PlanTop {
  plannedCents: number;
  spentCents: number;
  leftCents: number;
}

export interface PlanView {
  sections: PlanSectionView[];
  top: PlanTop;
  flexibleTile?: FlexibleTile;
}

export interface PlanOptions extends ViewOptions {
  showUnused?: boolean;
  keep?: Set<string>;
  averages?: boolean;
  today?: IsoDate;
  historyFrom?: IsoDate;
}

export type SectionKey = Variability | "unplanned";

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "fixed", label: "Fixed" },
  { key: "flexible", label: "Flexible" },
  { key: "non_monthly", label: "Non-monthly" },
  { key: "unplanned", label: "Unplanned" },
];

interface Exact {
  avgMonthCents: number;
  avgToDateCents: number;
  view: PlanRowView;
  capCents: number;
  spentCents: number;
}

// A hidden fixed category stays a bill, so Bills and Spending agree.
const isBudgeted = (c: Category): boolean =>
  c.kind === "expense" && (!c.disabled || c.variability === "fixed");

interface Average {
  avgMonthCents: number;
  avgToDateCents: number;
}

const NO_AVERAGE: Average = { avgMonthCents: 0, avgToDateCents: 0 };

export interface PlanRowInput {
  id: string;
  name: string;
  planCents: number;
  rolloverCents: number;
  spentCents: number;
  whole?: boolean;
  average?: Average;
}

const avgBarOf = (spentCents: number, avg: Average): AvgBar | null => {
  const top = Math.max(avg.avgMonthCents, spentCents);
  if (top <= 0) return null;
  return { fill: fraction(spentCents, top), tick: fraction(avg.avgToDateCents, top) };
};

const averageFields = (spentCents: number, average: Average, whole: boolean) => {
  const shown = {
    avgMonthCents: shownCents(average.avgMonthCents, whole),
    avgToDateCents: shownCents(average.avgToDateCents, whole),
  };
  return {
    fields: { ...shown, vsAvgCents: differenceCents(spentCents, average.avgToDateCents, whole) },
    avgBar: avgBarOf(shownCents(spentCents, whole), shown),
  };
};

export const planRowView = ({
  id,
  name,
  planCents,
  rolloverCents,
  spentCents,
  whole = true,
  average,
}: PlanRowInput): PlanRowView => {
  const cap = planCents + rolloverCents;
  const shown = {
    planCents: shownCents(planCents, whole),
    rolloverCents: shownCents(rolloverCents, whole),
    spentCents: shownCents(spentCents, whole),
  };
  const averaged = average ? averageFields(spentCents, average, whole) : null;
  return {
    id,
    name,
    ...shown,
    leftCents: Math.max(0, differenceCents(cap, spentCents, whole)),
    overCents: Math.max(0, differenceCents(spentCents, cap, whole)),
    unplanned: cap <= 0 && planCents <= 0,
    editPlanCents: planCents,
    bar: planFigure({
      plannedCents: shown.planCents + shown.rolloverCents,
      spentCents: shown.spentCents,
    }),
    avgBar: averaged?.avgBar ?? null,
    ...averaged?.fields,
  };
};

const sum = (cents: number[]): number => cents.reduce((a, b) => a + b, 0);

const exactRow = (
  id: string,
  name: string,
  planCents: number,
  rolloverCents: number,
  spentCents: number,
  whole: boolean,
  average?: Average,
  hidden = false,
): Exact => {
  const avg = average ?? NO_AVERAGE;
  const view = planRowView({
    id,
    name,
    planCents,
    rolloverCents,
    spentCents,
    whole,
    ...(average ? { average } : {}),
  });
  return {
    capCents: planCents + rolloverCents,
    spentCents,
    ...avg,
    view: hidden ? { ...view, hidden: true as const } : view,
  };
};

const HIDDEN_ROW = "hidden";

// With averages on, the whole-dollar average columns are apportioned so each adds up to its section
// total. Spent keeps the figure the Breakdown shows for the category, and Change is the difference
// of the two figures beside it.
const apportionedRows = (rows: Exact[], whole: boolean): PlanRowView[] => {
  const month = apportionShown(
    rows.map((r) => r.avgMonthCents),
    whole,
  );
  const toDate = apportionShown(
    rows.map((r) => r.avgToDateCents),
    whole,
  );
  return rows.map(({ view }, i) => {
    const shown = { avgMonthCents: month[i] ?? 0, avgToDateCents: toDate[i] ?? 0 };
    const spentCents = view.spentCents;
    return {
      ...view,
      ...shown,
      spentCents,
      vsAvgCents: spentCents - shown.avgToDateCents,
      avgBar: avgBarOf(spentCents, shown),
    };
  });
};

// The Flexible chip is the sum of its row changes, so the rows and the chip agree. Without rows
// it is the difference of the two figures shown on the tile.
const flexibleChip = (
  sections: PlanSectionView[],
  flexible: { spentCents: number; toDateCents: number },
  whole: boolean,
): number => {
  const rows = sections.find((s) => s.key === "flexible")?.rows;
  return rows
    ? sum(rows.map((r) => r.vsAvgCents ?? 0))
    : differenceCents(flexible.spentCents, flexible.toDateCents, whole);
};

// The ledger scans (spending, averages, bills) do not depend on showUnused, so they run once and
// each view built from them only chooses which rows to show.
const planBuilder = (
  snapshot: Snapshot,
  month: IsoMonth,
  { whole = true, keep, averages = false, today = snapshot.asOf, historyFrom }: PlanOptions = {},
): ((showUnused: boolean) => PlanView) => {
  const counted = countedSpending(snapshot, month, true);
  const known = new Set(snapshot.categories.map((c) => c.id));
  const spent = new Map<string, number>();
  for (const t of counted) {
    const id = known.has(t.categoryId ?? "") ? (t.categoryId ?? "") : UNCATEGORIZED_ROW;
    spent.set(id, (spent.get(id) ?? 0) - t.amountCents);
  }
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  const avgOf = new Map<string, CategoryAverage>(
    averages ? categoryAverages(snapshot, month, today).map((a) => [a.categoryId, a]) : [],
  );
  const averageFor = (id: string, key = id): Average | undefined =>
    averages ? { ...NO_AVERAGE, ...avgOf.get(key) } : undefined;
  const bills = new Map(billRows(snapshot, month, today).map((b) => [b.categoryId, b]));
  const sectionOf = (c: Category): Variability => c.variability ?? "flexible";
  const flexible = averages ? flexibleAverage(snapshot, month, today, historyFrom) : null;
  return (showUnused) => {
    const exactRows = new Map<SectionKey, Exact[]>();
    const put = (key: SectionKey, row: Exact) =>
      exactRows.set(key, [...(exactRows.get(key) ?? []), row]);
    for (const c of snapshot.categories.filter((cat) => isBudgeted(cat) && !off.has(cat.id))) {
      const line = lines.get(c.id);
      const bill = c.variability === "fixed" ? bills.get(c.id) : undefined;
      const row = exactRow(
        c.id,
        c.name,
        bill ? (bill.paidCents ?? bill.planCents) : (line?.plannedCents ?? 0),
        bill ? 0 : (line?.rolloverCents ?? 0),
        bill ? (bill.paidCents ?? 0) : (spent.get(c.id) ?? 0),
        whole,
        averageFor(c.id),
      );
      if (bill) row.view.editPlanCents = bill.lineCents;
      const used = row.capCents + row.spentCents !== 0;
      const key = sectionOf(c);
      const idle = key === "non_monthly" && !used && !keep?.has(c.id);
      const loose = !averages && key !== "fixed" && row.view.editPlanCents <= 0 && !idle;
      if (showUnused || keep?.has(c.id) || used) put(loose ? "unplanned" : key, row);
    }
    const lost = spent.get(UNCATEGORIZED_ROW) ?? 0;
    const lostAverage = averageFor(UNCATEGORIZED_ROW, UNCATEGORIZED);
    if (lost !== 0 || (lostAverage?.avgMonthCents ?? 0) > 0)
      put(
        averages ? "flexible" : "unplanned",
        exactRow(UNCATEGORIZED_ROW, UNCATEGORIZED, 0, 0, lost, whole, lostAverage),
      );
    const hiddenIds = snapshot.categories
      .filter(
        (c) => c.disabled && c.kind === "expense" && c.variability !== "fixed" && !off.has(c.id),
      )
      .map((c) => c.id);
    if (hiddenIds.length > 0) {
      const hiddenSpent = sum(hiddenIds.map((id) => spent.get(id) ?? 0));
      const mine = hiddenIds.map((id) => averageFor(id) ?? NO_AVERAGE);
      const hiddenAverage = averages
        ? {
            avgMonthCents: sum(mine.map((a) => a.avgMonthCents)),
            avgToDateCents: sum(mine.map((a) => a.avgToDateCents)),
          }
        : undefined;
      const row = exactRow(HIDDEN_ROW, "Hidden", 0, 0, hiddenSpent, whole, hiddenAverage, true);
      const idle = hiddenSpent === 0 && (hiddenAverage?.avgMonthCents ?? 0) === 0;
      if (averages ? !idle || showUnused : hiddenSpent !== 0)
        put(averages ? "flexible" : "unplanned", row);
    }

    const sections = SECTIONS.flatMap(({ key, label }): PlanSectionView[] => {
      const rows = exactRows.get(key) ?? [];
      if (rows.length === 0) return [];
      const cap = sum(rows.map((r) => r.capCents));
      const out = sum(rows.map((r) => r.spentCents));
      return [
        {
          key,
          label,
          rows: averages ? apportionedRows(rows, whole) : rows.map((r) => r.view),
          plannedCents: shownCents(cap, whole),
          spentCents: shownCents(out, whole),
          leftCents: differenceCents(cap, out, whole),
          ...(averages
            ? {
                avg: {
                  spentCents: shownCents(out, whole),
                  avgMonthCents: shownCents(sum(rows.map((r) => r.avgMonthCents)), whole),
                  avgToDateCents: shownCents(sum(rows.map((r) => r.avgToDateCents)), whole),
                },
              }
            : {}),
        },
      ];
    });
    const all = [...exactRows.values()].flat();
    const planned$ = sum(all.map((r) => r.capCents));
    const spent$ = sum(all.map((r) => r.spentCents));
    return {
      sections,
      top: {
        plannedCents: shownCents(planned$, whole),
        spentCents: shownCents(spent$, whole),
        leftCents: differenceCents(planned$, spent$, whole),
      },
      ...(flexible
        ? {
            flexibleTile: {
              spentCents: shownCents(flexible.spentCents, whole),
              avgMonthCents: shownCents(flexible.monthCents, whole),
              avgToDateCents: shownCents(flexible.toDateCents, whole),
              vsAvgCents: flexibleChip(sections, flexible, whole),
            },
          }
        : {}),
    };
  };
};

export const planView = (
  snapshot: Snapshot,
  month: IsoMonth,
  options: PlanOptions = {},
): PlanView => planBuilder(snapshot, month, options)(options.showUnused ?? true);

/** The view to show plus the same month with every row, from one pass over the ledger. */
export const planViews = (
  snapshot: Snapshot,
  month: IsoMonth,
  options: PlanOptions = {},
): { shown: PlanView; everything: PlanView } => {
  const build = planBuilder(snapshot, month, options);
  const shown = build(options.showUnused ?? true);
  return { shown, everything: options.showUnused === false ? build(true) : shown };
};

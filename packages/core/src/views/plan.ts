import { type CategoryAverage, categoryAverages, flexibleAverage } from "../budget/averages.ts";
import { withoutBillMoney } from "../budget/bill-money.ts";
import {
  type BillRow,
  billedElsewhere,
  billRows,
  carriedBillRows,
  markedBillRows,
} from "../budget/bills.ts";
import { budgetFor } from "../budget/for-month.ts";
import { breakdownView } from "../budget/hero.ts";
import { monthSpendByCategory } from "../budget/older.ts";
import { type PlanFigure, planFigure } from "../budget/plan-figures.ts";
import {
  billClaims,
  claimedCents,
  flexibleIds,
  lineRoomCents,
  linesLessBills,
} from "../budget/plan-lines.ts";
import { countedSpending, UNCATEGORIZED } from "../budget/spend.ts";
import { fraction } from "../chart.ts";
import { monthEnd } from "../dates.ts";
import type { Category, IsoDate, IsoMonth, Snapshot, Transaction, Variability } from "../domain.ts";
import type { PlanEdit } from "./cell-edit.ts";
import { cellLabels } from "./cell-labels.ts";
import { planEdits } from "./plan-edits.ts";
import { apportionShown, differenceCents, shownCents, type ViewOptions } from "./rounding.ts";

export const UNCATEGORIZED_ROW = "uncategorized";
export const TURNED_OFF_ROW = "turned_off";
const OUTSIDE_ROWS = "outside_rows";

export interface PlanRowView {
  id: string;
  exactCents?: number;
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
  billed?: true;
  avgMonthCents?: number;
  avgToDateCents?: number;
  vsAvgCents?: number;
  unbilledCents?: number;
  label?: string;
  edit?: PlanEdit;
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

export interface Unlisted {
  plannedCents: number;
  spentCents: number;
}

export interface PlanSectionView {
  key: SectionKey;
  exactPlannedCents?: number;
  label: string;
  rows: PlanRowView[];
  plannedCents: number;
  spentCents: number;
  leftCents: number;
  avg?: SectionAverages;
  unbudgeted?: true;
  isBillsTotal?: true;
  unlisted?: Unlisted;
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
  /** The month has no budget lines, so there is no plan to grade spending against. */
  unbudgeted?: true;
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
  planCents: number;
  rolloverCents: number;
  capCents: number;
  spentCents: number;
  hasAverage: boolean;
  /** The whole-dollar figure the Breakdown shows for this category, so Plan and Breakdown agree. */
  sharedSpentCents?: number | undefined;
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
    planCents,
    rolloverCents,
    capCents: planCents + rolloverCents,
    spentCents,
    hasAverage: average !== undefined,
    ...avg,
    view: hidden ? { ...view, hidden: true as const } : view,
  };
};

const sumExact = (rows: Exact[], pick: (r: Exact) => number): number => sum(rows.map(pick));

// The Flexible header is the sum of planned amounts. A category's rollover stays on its own row.
const roomOf = (key: SectionKey): ((r: Exact) => number) => {
  if (key === "unplanned") return () => 0;
  return key === "flexible" ? (r) => r.planCents : (r) => r.capCents;
};

/**
 * Shown totals for sections of one figure. Flexible keeps its own rounding, so it equals the
 * Flexible tile and the Overview chip. With `withTop`, the other sections are apportioned so all
 * sections add up to the rounded top figure.
 */
const sectionTotals = (
  groups: Exact[][],
  keys: SectionKey[],
  pick: (r: Exact, key: SectionKey) => number,
  whole: boolean,
  withTop: boolean,
): number[] => {
  const exact = groups.map((rows, i) => sumExact(rows, (r) => pick(r, keys[i] ?? "flexible")));
  const own = exact.map((c) => shownCents(c, whole));
  const pinned = keys.indexOf("flexible");
  if (!withTop || !whole || pinned < 0) {
    if (!withTop || !whole) return own;
    return apportionShown(exact, whole);
  }
  const rest = apportionShown(
    exact.filter((_, i) => i !== pinned),
    whole,
    shownCents(sum(exact), whole) - (own[pinned] ?? 0),
  );
  let next = 0;
  return exact.map((_, i) => (i === pinned ? (own[i] ?? 0) : (rest[next++] ?? 0)));
};

interface SettledSection {
  exactPlannedCents?: number;
  rows: PlanRowView[];
  unlisted?: Unlisted;
  plannedCents: number;
  spentCents: number;
  avgMonthCents: number;
  avgToDateCents: number;
}

/**
 * Spent per row. A row the Breakdown also shows takes the Breakdown's figure, so one category shows
 * the same dollars everywhere. The other rows are apportioned among themselves. A section total is
 * the sum of these rows.
 */
const spentRows = (rows: Exact[], whole: boolean): number[] => {
  if (!whole) return rows.map((r) => r.spentCents);
  const own = rows.filter((r) => r.sharedSpentCents === undefined);
  const apportioned = apportionShown(own.map((r) => r.spentCents));
  let next = 0;
  return rows.map((r) => r.sharedSpentCents ?? apportioned[next++] ?? 0);
};

const unlistedOf = (row: PlanRowView | undefined): { unlisted?: Unlisted } =>
  row ? { unlisted: { plannedCents: row.planCents, spentCents: row.spentCents } } : {};

const interleaved = (a: number[], b: number[]): number[] => a.flatMap((x, i) => [x, b[i] ?? 0]);

/**
 * Every figure of the Plan rounded from the same cents: sections add up to the top figures and the
 * rows of a section add up to it, each by largest remainder. Left and Over subtract the shown
 * figures.
 */
const settled = (groups: Exact[][], keys: SectionKey[], whole: boolean): SettledSection[] => {
  const planned = sectionTotals(groups, keys, (r, key) => roomOf(key)(r), whole, true);
  const avgMonth = sectionTotals(groups, keys, (r) => r.avgMonthCents, whole, false);
  const avgToDate = sectionTotals(groups, keys, (r) => r.avgToDateCents, whole, false);
  return groups.map((rows, g) => {
    const cap =
      keys[g] === "flexible"
        ? interleaved(
            apportionShown(
              rows.map((r) => r.planCents),
              whole,
              planned[g],
            ),
            apportionShown(
              rows.map((r) => r.rolloverCents),
              whole,
            ),
          )
        : apportionShown(
            rows.flatMap((r) => [r.planCents, r.rolloverCents]),
            whole,
            keys[g] === "unplanned" ? undefined : planned[g],
          );
    const out = spentRows(rows, whole);
    const spentTotal = sum(out);
    const month = apportionShown(
      rows.map((r) => r.avgMonthCents),
      whole,
      avgMonth[g],
    );
    const toDate = apportionShown(
      rows.map((r) => r.avgToDateCents),
      whole,
      avgToDate[g],
    );
    const views = rows.map((r, i) => {
      const view = planRowView({
        id: r.view.id,
        name: r.view.name,
        planCents: cap[2 * i] ?? 0,
        rolloverCents: cap[2 * i + 1] ?? 0,
        spentCents: out[i] ?? 0,
        whole,
        ...(r.hasAverage
          ? { average: { avgMonthCents: month[i] ?? 0, avgToDateCents: toDate[i] ?? 0 } }
          : {}),
      });
      return {
        ...view,
        ...(keys[g] === "fixed" ? { exactCents: Math.max(0, r.capCents) } : {}),
        unplanned: r.view.unplanned,
        editPlanCents: r.view.editPlanCents,
        ...(r.view.hidden ? { hidden: true as const } : {}),
        ...(r.view.billed ? { billed: true as const } : {}),
        ...(r.view.unbilledCents === undefined ? {} : { unbilledCents: r.view.unbilledCents }),
        ...(r.view.label === undefined ? {} : { label: r.view.label }),
        ...(r.view.edit === undefined ? {} : { edit: r.view.edit }),
      };
    });
    return {
      rows: views.filter((view) => view.id !== OUTSIDE_ROWS),
      ...unlistedOf(views.find((view) => view.id === OUTSIDE_ROWS)),
      plannedCents: planned[g] ?? 0,
      ...(keys[g] === "fixed" ? { exactPlannedCents: sumExact(rows, roomOf("fixed")) } : {}),
      spentCents: spentTotal,
      avgMonthCents: avgMonth[g] ?? 0,
      avgToDateCents: avgToDate[g] ?? 0,
    };
  });
};

interface FlexibleFigures {
  spentCents: number;
  monthCents: number;
  toDateCents: number;
}

/**
 * The Flexible tile takes its figures from the Flexible rows shown below it, so the chip is the
 * difference of the sums the rows add up to. With no Flexible rows it rounds the exact figures.
 */
const flexibleTileOf = (
  flexible: FlexibleFigures,
  section: PlanSectionView | undefined,
  whole: boolean,
): FlexibleTile => {
  if (section?.avg) {
    const { spentCents, avgMonthCents, avgToDateCents } = section.avg;
    return { spentCents, avgMonthCents, avgToDateCents, vsAvgCents: spentCents - avgToDateCents };
  }
  return {
    spentCents: shownCents(flexible.spentCents, whole),
    avgMonthCents: shownCents(flexible.monthCents, whole),
    avgToDateCents: shownCents(flexible.toDateCents, whole),
    vsAvgCents: differenceCents(flexible.spentCents, flexible.toDateCents, whole),
  };
};

const HIDDEN_ROW = "hidden";

/** Spending alone: every Planned, Left and Over figure is gone, guessed bill amounts included. */
const ungraded = (view: PlanView): PlanView => ({
  ...view,
  unbudgeted: true,
  sections: view.sections.map((s) => ({
    ...s,
    unbudgeted: true,
    plannedCents: 0,
    leftCents: 0,
    ...(s.unlisted ? { unlisted: { ...s.unlisted, plannedCents: 0 } } : {}),
    rows: s.rows.map((r) => ({
      ...r,
      planCents: 0,
      rolloverCents: 0,
      leftCents: 0,
      overCents: 0,
      unplanned: true,
      bar: null,
    })),
  })),
  top: { ...view.top, plannedCents: 0, leftCents: 0 },
});

const spentOutsideBills = (counted: Transaction[], bills: BillRow[]): Map<string, number> => {
  const paying = new Set(bills.flatMap((b) => b.payments.map((p) => p.id)));
  const loose = new Map<string, number>();
  for (const t of counted)
    if (!paying.has(t.id))
      loose.set(t.categoryId ?? "", (loose.get(t.categoryId ?? "") ?? 0) - t.amountCents);
  return loose;
};

const markedPlanCents = (snapshot: Snapshot, month: IsoMonth, marked: BillRow[]): number => {
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const flexible = flexibleIds(snapshot);
  return sum(
    [...billClaims(marked)].map(([categoryId, claim]) => {
      const line = lines.get(categoryId);
      const room = line ? lineRoomCents(line, flexible.has(categoryId)) : 0;
      return Math.max(claim.scheduledCents, Math.min(claimedCents(claim), room));
    }),
  );
};

const spendingOf = (snapshot: Snapshot, month: IsoMonth, whole: boolean) => {
  const rest = withoutBillMoney(snapshot);
  const inCategory = monthSpendByCategory(rest, month, true);
  const all = monthSpendByCategory(snapshot, month, true);
  const known = new Set(snapshot.categories.map((c) => c.id));
  const spent = new Map<string, number>();
  for (const [categoryId, cents] of inCategory) {
    const id = known.has(categoryId) ? categoryId : UNCATEGORIZED_ROW;
    spent.set(id, (spent.get(id) ?? 0) + cents);
  }
  const shared = new Map<string, number>();
  if (whole)
    for (const slice of breakdownView(snapshot, `${month}-01`, monthEnd(month)).slices)
      for (const part of slice.inside ?? [slice]) shared.set(part.categoryId ?? "", part.cents);
  // Categories that gave money to Bills take their own figure, not the Breakdown's.
  const moved = new Set(
    [...all]
      .filter(([id, cents]) => inCategory.get(id) !== cents)
      .map(([id]) => (known.has(id) ? id : "")),
  );
  return {
    rest,
    spent,
    billedSpent: sum([...all.values()]) - sum([...inCategory.values()]),
    sharedOf: (ids: string[]): number | undefined =>
      whole && !ids.some((id) => moved.has(id))
        ? sum(ids.map((id) => shared.get(id) ?? 0))
        : undefined,
  };
};

const offIdsOf = (snapshot: Snapshot): Set<string> =>
  new Set(snapshot.budgetSettings?.offCategoryIds);

const hiddenIdsOf = (snapshot: Snapshot, off: Set<string>): string[] =>
  snapshot.categories
    .filter(
      (c) => c.disabled && c.kind === "expense" && c.variability !== "fixed" && !off.has(c.id),
    )
    .map((c) => c.id);

const flexibleSeen = new WeakMap<Snapshot, Map<string, number>>();

/** The Flexible spent that Budget shows, without the rest of the plan. Every screen reads this. */
export const flexibleShownCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  { whole = true }: ViewOptions = {},
): number => {
  const seen = flexibleSeen.get(snapshot) ?? new Map<string, number>();
  flexibleSeen.set(snapshot, seen);
  const key = `${month}|${whole}`;
  const cents = seen.get(key) ?? deriveFlexibleShown(snapshot, month, whole);
  seen.set(key, cents);
  return cents;
};

const deriveFlexibleShown = (snapshot: Snapshot, month: IsoMonth, whole: boolean): number => {
  const { spent, sharedOf } = spendingOf(snapshot, month, whole);
  const off = offIdsOf(snapshot);
  const groups = snapshot.categories
    .filter((c) => isBudgeted(c) && !off.has(c.id) && (c.variability ?? "flexible") === "flexible")
    .map((c) => [c.id]);
  groups.push(hiddenIdsOf(snapshot, off));
  const rows = groups.map((ids) => ({
    shared: sharedOf(ids),
    cents: sum(ids.map((id) => spent.get(id) ?? 0)),
  }));
  rows.push({ shared: sharedOf([""]), cents: spent.get(UNCATEGORIZED_ROW) ?? 0 });
  const own = rows.filter((r) => r.shared === undefined);
  return sum(rows.map((r) => r.shared ?? 0)) + shownCents(sum(own.map((r) => r.cents)), whole);
};

// The ledger scans (spending, averages, bills) do not depend on showUnused, so they run once and
// each view built from them only chooses which rows to show.
const planBuilder = (
  snapshot: Snapshot,
  month: IsoMonth,
  { whole = true, keep, averages = false, today = snapshot.asOf, historyFrom }: PlanOptions = {},
): ((showUnused: boolean) => PlanView) => {
  const { rest, spent, billedSpent, sharedOf } = spendingOf(snapshot, month, whole);
  const counted = countedSpending(rest, month, true);
  const off = offIdsOf(snapshot);
  const avgOf = new Map<string, CategoryAverage>(
    averages ? categoryAverages(rest, month, today).map((a) => [a.categoryId, a]) : [],
  );
  const averageFor = (id: string, key = id): Average | undefined =>
    averages ? { ...NO_AVERAGE, ...avgOf.get(key) } : undefined;
  const billList = billRows(snapshot, month, today);
  const bills = new Map(billList.map((b) => [b.categoryId, b]));
  const fixedIds = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  const marked = markedBillRows(snapshot, month, today);
  const carried = carriedBillRows(snapshot, month, today);
  const taken = billedElsewhere([...billList.filter((b) => fixedIds.has(b.categoryId)), ...marked]);
  const own = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l.plannedCents]));
  const lines = linesLessBills(snapshot, month, marked);
  const unplannedMonth = lines.size === 0;
  const billedPlan = markedPlanCents(snapshot, month, marked);
  const editOf = planEdits(snapshot, month, billClaims(marked));
  const labels = cellLabels(snapshot.categories);
  const loose = spentOutsideBills(counted, [...billList, ...marked, ...carried]);
  const sectionOf = (c: Category): Variability => c.variability ?? "flexible";
  const flexible = averages ? flexibleAverage(snapshot, month, today, historyFrom) : null;
  return (showUnused) => {
    let billedFromUnplanned = 0;
    const exactRows = new Map<SectionKey, Exact[]>();
    const put = (key: SectionKey, row: Exact) =>
      exactRows.set(key, [...(exactRows.get(key) ?? []), row]);
    for (const c of snapshot.categories.filter((cat) => isBudgeted(cat) && !off.has(cat.id))) {
      const line = lines.get(c.id);
      const bill = c.variability === "fixed" ? bills.get(c.id) : undefined;
      const billed = c.variability === "fixed" ? (taken.get(c.id) ?? 0) : 0;
      const outside =
        !unplannedMonth &&
        c.variability === "fixed" &&
        !bill &&
        !line?.plannedCents &&
        !line?.rolloverCents &&
        (spent.get(c.id) ?? 0) !== billed;
      const planned = line?.plannedCents ?? 0;
      const billsCents = bill ? Math.max(planned, bill.scheduledCents) : planned;
      const row = exactRow(
        c.id,
        c.name,
        billsCents,
        bill
          ? 0
          : Math.max(line?.rolloverCents ?? 0, c.variability === "fixed" ? -planned : -Infinity),
        (spent.get(c.id) ?? 0) - (outside ? billed : 0),
        whole,
        averageFor(c.id),
      );
      const billedAway = c.variability !== "fixed" && line && line.plannedCents !== own.get(c.id);
      if (billedAway) {
        row.view.editPlanCents = own.get(c.id) ?? 0;
        row.view.billed = true;
      }
      if (bill) row.view.editPlanCents = bill.lineCents;
      const edit = editOf(c, bill);
      if (edit) row.view.edit = edit;
      const label = labels.get(c.id);
      if (label !== undefined && label !== c.name) row.view.label = label;
      if (outside) billedFromUnplanned += billed;
      if (!(outside && billed)) row.sharedSpentCents = sharedOf([c.id]);
      if (c.variability === "fixed")
        row.view.unbilledCents = shownCents(loose.get(c.id) ?? 0, whole);
      const used = row.capCents !== 0 || row.spentCents !== 0 || row.view.billed === true;
      const key = sectionOf(c);
      const idle = key === "non_monthly" && !used && !keep?.has(c.id);
      const unlined = !averages && key !== "fixed" && row.view.editPlanCents <= 0 && !idle;
      if (showUnused || keep?.has(c.id) || used) put(unlined || outside ? "unplanned" : key, row);
    }
    const lost = spent.get(UNCATEGORIZED_ROW) ?? 0;
    const lostAverage = averageFor(UNCATEGORIZED_ROW, UNCATEGORIZED);
    if (lost !== 0 || (lostAverage?.avgMonthCents ?? 0) > 0) {
      const row = exactRow(UNCATEGORIZED_ROW, UNCATEGORIZED, 0, 0, lost, whole, lostAverage);
      row.sharedSpentCents = sharedOf([""]);
      put(averages ? "flexible" : "unplanned", row);
    }
    const hiddenIds = hiddenIdsOf(snapshot, off);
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
      row.sharedSpentCents = sharedOf(hiddenIds);
      const idle = hiddenSpent === 0 && (hiddenAverage?.avgMonthCents ?? 0) === 0;
      if (averages ? !idle || showUnused : hiddenSpent !== 0)
        put(averages ? "flexible" : "unplanned", row);
    }
    const offIds = snapshot.categories
      .filter((c) => c.kind === "expense" && off.has(c.id))
      .map((c) => c.id);
    const offSpent = sum(offIds.map((id) => spent.get(id) ?? 0));
    if (offSpent !== 0) {
      const row = exactRow(TURNED_OFF_ROW, "Turned off", 0, 0, offSpent, whole, undefined, true);
      row.sharedSpentCents = sharedOf(offIds);
      put("unplanned", row);
    }

    const billSpent = billedSpent + billedFromUnplanned;
    if (billedPlan !== 0 || billSpent !== 0)
      put("fixed", exactRow(OUTSIDE_ROWS, OUTSIDE_ROWS, billedPlan, 0, billSpent, whole));

    const present = SECTIONS.filter(({ key }) => (exactRows.get(key) ?? []).length > 0);
    const keys = present.map(({ key }) => key);
    const done = settled(
      keys.map((key) => exactRows.get(key) ?? []),
      keys,
      whole,
    );
    const sections = present.map(({ key, label }, i): PlanSectionView => {
      const s = done[i] as SettledSection;
      return {
        key,
        label,
        rows: s.rows,
        plannedCents: s.plannedCents,
        ...(s.exactPlannedCents === undefined ? {} : { exactPlannedCents: s.exactPlannedCents }),
        spentCents: s.spentCents,
        leftCents: s.plannedCents - s.spentCents,
        ...(key === "fixed" ? { isBillsTotal: true as const } : {}),
        ...(s.unlisted ? { unlisted: s.unlisted } : {}),
        ...(averages
          ? {
              avg: {
                spentCents: s.spentCents,
                avgMonthCents: s.avgMonthCents,
                avgToDateCents: s.avgToDateCents,
              },
            }
          : {}),
      };
    });
    const planned$ = sum(sections.map((s) => s.plannedCents));
    const spent$ = sum(sections.map((s) => s.spentCents));
    const view: PlanView = {
      sections,
      top: { plannedCents: planned$, spentCents: spent$, leftCents: planned$ - spent$ },
      ...(flexible
        ? {
            flexibleTile: flexibleTileOf(
              flexible,
              sections.find((s) => s.key === "flexible"),
              whole,
            ),
          }
        : {}),
    };
    return unplannedMonth ? ungraded(view) : view;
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

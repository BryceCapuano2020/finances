import {
  autoBudget,
  billCard,
  billsScheduled,
  billsView,
  budgetFor,
  categoriesWithHistory,
  type IsoMonth,
  monthLines,
  monthOf,
  type PlanSectionView,
  planViews,
  type SectionKey,
  suggestBudget,
  thirdPaycheck,
  type Variability,
  withDefaults,
} from "@finances/core";
import { type BudgetBills, budgetBills } from "./bill-card.ts";
import { type CellTargets, cellMaker } from "./budget-cells.ts";
import { type BudgetFunds, budgetFunds } from "./budget-funds.ts";
import { type BudgetRow, budgetRow, type GroupKind, type RowContext } from "./budget-rows.ts";
import { daysLeft, type PlanComparison, type PlanRow, unusedYearly } from "./budget-rows-text.ts";
import { EMPTY_SETTINGS, turnedOff } from "./budget-settings.ts";
import { type Params, prepare, text, type View, type ViewContext } from "./context.ts";
import { monthName, shortDate } from "./dates.ts";
import { heroChip } from "./hero.ts";

export interface BudgetTile {
  label: string;
  value: string;
  over: boolean;
  chip: { arrow: "down" | "up"; amount: string; tone: "pos" | "neutral" } | null;
}

export interface BudgetGroup {
  key: string;
  title: string;
  aside: string | null;
  quiet: boolean;
  rows: BudgetRow[];
}

export interface BudgetScreenView {
  month: IsoMonth;
  label: string;
  closed: boolean;
  fresh: boolean;
  views: { value: PlanComparison; label: string; selected: boolean }[];
  tiles: BudgetTile[];
  third: { label: string; value: string } | null;
  suggest: { enabled: boolean } | null;
  flexible: BudgetGroup | null;
  bills: BudgetBills | null;
  nonMonthly: BudgetGroup | null;
  unplanned: BudgetGroup | null;
  unused: BudgetGroup | null;
  turnedOff: { id: string; name: string }[];
  funds: BudgetFunds;
}

const KINDS: Record<SectionKey, GroupKind> = {
  fixed: { lumpy: false, quiet: false },
  flexible: { lumpy: false, quiet: false },
  non_monthly: { lumpy: true, quiet: false },
  unplanned: { lumpy: false, quiet: true },
};

const VIEW_LABELS: [PlanComparison, string][] = [
  ["avg", "Against avg month"],
  ["plan", "Against plan"],
];

const kept = (params: Params): string[] =>
  Array.isArray(params.keep) ? params.keep.filter((k): k is string => typeof k === "string") : [];

export const monthParam = (params: Params, today: string): IsoMonth =>
  (text(params, "month") ?? today).slice(0, 7);

export const budgetScreen = (context: ViewContext, params: Params = {}) => {
  const { snapshot, today, historyFrom, money } = prepare(context, params);
  const month = monthParam(params, today);
  const current = monthOf(today);
  const view: PlanComparison = withDefaults(snapshot.preferences ?? {}).planCompare;
  const settings = snapshot.budgetSettings ?? EMPTY_SETTINGS;
  const empty = budgetFor(snapshot, month).length === 0;
  const fresh = (empty || params.opened === true) && month >= current;
  const byPlan = view === "plan";
  const closed = month < current;
  const groupOf = new Map(snapshot.categories.map((c) => [c.id, c.group]));
  const keep = new Set([...categoriesWithHistory(snapshot, month, today), ...kept(params)]);
  const { shown: plan, everything } = planViews(snapshot, month, {
    whole: money.whole,
    showUnused: fresh,
    keep,
    averages: !byPlan,
    today,
    historyFrom,
  });
  const withGroup = (r: PlanSectionView["rows"][number]): PlanRow => ({
    ...r,
    group: groupOf.get(r.id) ?? "",
  });
  const sectionOf = (key: SectionKey) => plan.sections.find((s) => s.key === key);
  const rowsOf = (key: SectionKey) => (sectionOf(key)?.rows ?? []).map(withGroup);
  const typed = monthLines(snapshot.budget, month);
  const third = closed ? null : thirdPaycheck(snapshot, month);
  const variability = new Map<string, Variability>();
  for (const s of everything.sections)
    for (const r of s.rows) if (s.key !== "unplanned") variability.set(r.id, s.key);
  const everyRow = everything.sections.flatMap((s) => s.rows.map(withGroup));
  const bills = billsView(snapshot, month, today, { whole: money.whole });
  const scheduled = billsScheduled(snapshot, month);
  const idle = (r: PlanRow) =>
    !r.billed &&
    ((scheduled.has(r.id) && r.planCents === 0 && r.spentCents === 0) ||
      (variability.get(r.id) === "non_monthly" && unusedYearly(r)));
  const open = (key: SectionKey) => key === "flexible" || key === "unplanned";
  const shownIds = new Set(
    (["fixed", "flexible", "non_monthly", "unplanned"] as const).flatMap((k) =>
      rowsOf(k)
        .filter((r) => open(k) || k === "fixed" || !idle(r))
        .map((r) => r.id),
    ),
  );
  const unusedRows = everyRow.filter(
    (r) =>
      !r.hidden &&
      !shownIds.has(r.id) &&
      !(scheduled.has(r.id) && variability.get(r.id) === "non_monthly"),
  );
  const targets: CellTargets = new Map();
  const cell = cellMaker(money, targets, closed);
  const rows: RowContext = {
    snapshot,
    money,
    cell,
    view,
    upcoming: month > current,
    noPlan: plan.unbudgeted === true && closed,
  };
  const aside = (key: SectionKey): string | null => {
    const section = sectionOf(key);
    if (!section) return null;
    if (byPlan)
      return key === "unplanned" || section.unbudgeted
        ? money.formatNet(section.spentCents)
        : `${money.formatNet(section.spentCents)} of ${money.formatDollars(section.plannedCents)} planned`;
    return key === "non_monthly" ? money.formatNet(section.spentCents) : null;
  };
  const group = (key: "flexible" | "non_monthly" | "unplanned"): BudgetGroup | null => {
    const found = sectionOf(key);
    if (!found) return null;
    const kind = { ...KINDS[key], lumpy: key === "unplanned" ? !byPlan : KINDS[key].lumpy };
    return {
      key,
      title: key === "unplanned" ? "Unplanned" : found.label,
      aside: aside(key),
      quiet: kind.quiet,
      rows: rowsOf(key)
        .filter((r) => open(key) || !idle(r))
        .map((r) => budgetRow(r, rows, kind)),
    };
  };
  const unused: BudgetGroup | null = unusedRows.length
    ? {
        key: "unused",
        title: `${unusedRows.length} unused`,
        aside: null,
        quiet: false,
        rows: unusedRows.map((r) => budgetRow(r, rows, { lumpy: false, quiet: false })),
      }
    : null;
  const tiles = ((): BudgetTile[] => {
    const tile = (label: string, value: string): BudgetTile => ({
      label,
      value,
      over: false,
      chip: null,
    });
    const { top, flexibleTile } = plan;
    if (byPlan) {
      const spent = tile("Spent", money.formatNet(top.spentCents));
      if (plan.unbudgeted) return [spent];
      const last =
        top.leftCents < 0
          ? { ...tile("Over", money.formatDollars(-top.leftCents)), over: true }
          : tile("Left", money.formatDollars(top.leftCents));
      return [tile("Planned", money.formatDollars(top.plannedCents)), spent, last];
    }
    const reference = flexibleTile
      ? closed
        ? flexibleTile.avgMonthCents
        : flexibleTile.avgToDateCents
      : 0;
    const flexible = {
      ...tile("Flexible", money.formatNet(flexibleTile?.spentCents ?? 0)),
      chip:
        flexibleTile && reference > 0 ? heroChip(money, flexibleTile.vsAvgCents, reference) : null,
    };
    return closed
      ? [flexible]
      : [
          flexible,
          tile("Bills remaining", money.formatDollars(bills.leftCents)),
          tile("Days left", String(daysLeft(month, today))),
        ];
  })();
  const screen: BudgetScreenView = {
    month,
    label: `${monthName(month)} ${month.slice(0, 4)}`,
    closed,
    fresh,
    views: VIEW_LABELS.map(([value, label]) => ({ value, label, selected: value === view })),
    tiles,
    third: third
      ? {
          label: `Third paycheck ${shortDate(third.paydays.at(-1) ?? month)}`,
          value: `${money.formatDollars(third.routeToSavingsCents)} to savings`,
        }
      : null,
    suggest:
      fresh && typed.length === 0
        ? { enabled: suggestBudget(typed, autoBudget(snapshot, month)).length > 0 }
        : null,
    flexible: group("flexible"),
    bills: budgetBills(billCard(sectionOf("fixed"), bills), {
      snapshot,
      money,
      cell,
      month,
      readOnly: closed,
    }),
    nonMonthly: group("non_monthly"),
    unplanned: group("unplanned"),
    unused,
    turnedOff: turnedOff(snapshot.categories, settings.offCategoryIds).map(({ id, name }) => ({
      id,
      name,
    })),
    funds: budgetFunds(snapshot, settings, scheduled, today, money),
  };
  return { screen, targets };
};

export const budget: View = (context, params) => budgetScreen(context, params).screen;

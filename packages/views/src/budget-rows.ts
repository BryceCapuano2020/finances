import { type Snapshot, UNCATEGORIZED_ROW } from "@finances/core";
import { type BudgetCell, exactCents, type MakeCell } from "./budget-cells.ts";
import { overLabel, type PlanComparison, type PlanRow } from "./budget-rows-text.ts";
import { type IconKey, iconFor } from "./category-icon.ts";
import type { MoneyFormat } from "./format.ts";
import { heroChip } from "./hero.ts";
import type { Text } from "./row.ts";

export interface BudgetFigure {
  label: string;
  value: string;
}

export interface BudgetBar {
  fill: number;
  spill: number;
  tick: number | null;
}

export interface BudgetRow {
  key: string;
  id: string;
  name: string;
  icon: IconKey;
  opens: boolean;
  spent: Text;
  bar: BudgetBar | null;
  cell: BudgetCell | null;
  rollover: string | null;
  left: BudgetFigure | null;
  over: string | null;
  average: BudgetFigure | null;
  chip: { arrow: "down" | "up"; amount: string; tone: "pos" | "neutral" } | null;
  canTurnOff: boolean;
}

export interface RowContext {
  snapshot: Snapshot;
  money: MoneyFormat;
  cell: MakeCell;
  view: PlanComparison;
  upcoming: boolean;
  noPlan: boolean;
}

export interface GroupKind {
  lumpy: boolean;
  quiet: boolean;
}

const averageLabel = (upcoming: boolean): string => (upcoming ? "Avg month" : "Avg to date");

const bar = (r: PlanRow, context: RowContext, { lumpy }: GroupKind): BudgetBar | null => {
  if (context.view === "plan") return r.bar && { fill: r.bar.fill, spill: r.bar.spill, tick: null };
  if (lumpy) return null;
  return { fill: r.avgBar?.fill ?? 0, spill: 0, tick: r.avgBar?.tick ?? null };
};

const planFigures = (r: PlanRow, context: RowContext, { quiet }: GroupKind) => {
  const { money, cell, noPlan } = context;
  const over = r.overCents > 0 ? overLabel(money, exactCents, r.overCents) : null;
  const roll = r.rolloverCents;
  const sign = roll < 0 ? "-" : "+";
  const plan = noPlan
    ? { cell: null, rollover: null }
    : {
        cell: r.edit ? cell(`row:${r.id}`, r.edit, r.label ?? r.name, r.planCents) : null,
        rollover: roll === 0 ? null : `${sign}${money.formatDollars(Math.abs(roll))} rollover`,
      };
  const hasLeft = !over && !quiet && !r.unplanned;
  return {
    ...plan,
    over,
    left: hasLeft ? { label: "Left", value: money.formatDollars(r.leftCents) } : null,
  };
};

const averageFigures = (r: PlanRow, { money, upcoming }: RowContext) => {
  const usual = (upcoming ? r.avgMonthCents : r.avgToDateCents) ?? 0;
  const compared = (r.avgToDateCents ?? 0) > 0 || r.id === UNCATEGORIZED_ROW;
  return {
    average: { label: averageLabel(upcoming), value: money.formatDollars(usual) },
    chip: compared ? heroChip(money, r.vsAvgCents ?? 0, r.avgToDateCents ?? 0) : null,
  };
};

export const budgetRow = (r: PlanRow, context: RowContext, kind: GroupKind): BudgetRow => {
  const { snapshot, money, view } = context;
  const bare = r.hidden === true || r.id === UNCATEGORIZED_ROW;
  const base: BudgetRow = {
    key: r.id,
    id: r.id,
    name: r.name,
    icon: iconFor(snapshot.categories, r.name, r.group),
    opens: !bare,
    spent: { text: money.formatNet(r.spentCents), tone: r.spentCents < 0 ? "in" : null },
    bar: bar(r, context, kind),
    cell: null,
    rollover: null,
    left: null,
    over: null,
    average: null,
    chip: null,
    canTurnOff: !bare,
  };
  if (view === "plan") return bare ? base : { ...base, ...planFigures(r, context, kind) };
  return kind.lumpy ? base : { ...base, ...averageFigures(r, context) };
};

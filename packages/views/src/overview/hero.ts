import {
  type CompareTo,
  differenceCents,
  flexibleShownCents,
  heroFigures,
  type IsoDate,
  landedCurve,
  overviewStrip,
  type Period,
  pinProjected,
  pinSpent,
  projectedCurve,
  projectedFlexibleCents,
  type Snapshot,
  yearSpentCents,
} from "@finances/core";
import { referenceName, versusName } from "../compare.ts";
import type { MoneyFormat } from "../format.ts";
import {
  type comparedRows,
  projectedVisible,
  type SpendingChart,
  spendingReserve,
  spendingView,
} from "../hero.ts";
import { firstDataIndex, hoverLabel } from "../hero-hover.ts";
import { budgetMonth, periodThrough } from "../period.ts";

const shownSpent = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  whole: boolean,
): number | null => {
  if (period.start > today) return null;
  if (period.kind === "month") {
    return flexibleShownCents(snapshot, budgetMonth(period), { whole });
  }
  if (period.kind !== "year" || period.end < today) return null;
  return yearSpentCents(snapshot, Number(period.start.slice(0, 4)), today, { whole });
};

export const heroModel = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  choice: {
    to: CompareTo;
    wanted: CompareTo;
    compared: ReturnType<typeof comparedRows>;
    picked: SpendingChart;
    historyFrom: IsoDate | undefined;
    money: MoneyFormat;
  },
) => {
  const { to, wanted, compared, picked, historyFrom, money } = choice;
  const { lacking, loading, failed } = compared;
  const month = budgetMonth(period);
  const figures = heroFigures(snapshot, month, today);
  const exact = spendingView(compared.snapshot, period, today, to, compared.since);
  const spent = shownSpent(snapshot, period, today, money.whole);
  const cmp = spent === null ? exact : pinSpent(exact, spent);
  const name = referenceName(to, cmp.referenceLabel, period.kind);
  const hasReference = cmp.referenceComplete && !loading && !(lacking && failed);
  const chart: SpendingChart =
    picked === "difference" && !hasReference && !loading ? "flexible" : picked;
  const curve =
    hasReference &&
    period.kind === "month" &&
    projectedVisible(periodThrough(period, today)) &&
    figures.daysLeft > 0
      ? projectedCurve(cmp.current, cmp.reference)
      : null;
  const ahead =
    curve === null
      ? null
      : to === "lastYear"
        ? projectedFlexibleCents(compared.snapshot, month, today, to, compared.since)
        : projectedFlexibleCents(snapshot, month, today, to, historyFrom);
  const projectedCents = pinProjected(ahead, exact, cmp);
  return {
    strip: overviewStrip(snapshot, period, today, { whole: money.whole }),
    cmp,
    name,
    versus: versusName(name),
    upcoming: period.start > today,
    chart,
    difference: chart === "difference",
    waiting: chart === "difference" && loading,
    reserveCents: lacking ? spendingReserve(snapshot, period, wanted) : null,
    note: failed ? `Could not load ${lacking ? "the average" : "last year"}` : null,
    reference: hasReference ? cmp.reference : [],
    projection: curve && projectedCents !== null ? landedCurve(curve, projectedCents) : curve,
    planCents: period.kind === "month" && figures.flexPlanCents > 0 ? figures.flexPlanCents : null,
    first: firstDataIndex(
      period,
      period.kind === "year" ? (snapshot.older?.firstDate ?? historyFrom) : historyFrom,
    ),
  };
};

export type HeroModel = ReturnType<typeof heroModel>;

export const heroAt = (money: MoneyFormat, model: HeroModel, hovered: number | null) => {
  const { cmp, difference } = model;
  const length = Math.max(cmp.reference.length, cmp.current.length, 2);
  const todayIndex = cmp.current.length - 1;
  const hover = hovered !== null && hovered < length ? hovered : null;
  const index = Math.min(hover ?? todayIndex, todayIndex);
  const spent = cmp.current[index] ?? cmp.spentCents;
  const gap = differenceCents(cmp.current[index] ?? 0, cmp.reference[index] ?? 0, money.whole);
  return {
    hover,
    label: difference ? `Against ${model.versus}` : "Flexible spending",
    value: model.waiting ? "\u00a0" : difference ? money.formatSigned(gap) : money.formatNet(spent),
    moneyIn: !difference && (cmp.current[index] ?? cmp.spentCents) < 0,
  };
};

export interface TipRow {
  label: string;
  value: string;
  gapCents?: number;
}

export const tipRows = (
  money: MoneyFormat,
  chart: {
    period: Period;
    current: number[];
    reference: number[];
    projection: number[] | null;
    name: string;
    upcoming: boolean;
    difference: boolean;
    today: IsoDate;
  },
  hover: number,
): { date: string; rows: TipRow[] } => {
  const { period, current, reference, projection, difference } = chart;
  const last = current.length - 1;
  const ahead = hover > last;
  const refAt = reference[hover];
  const spentAt = ahead ? null : (current[hover] ?? 0);
  const projectedAt = ahead ? (projection?.[hover - last] ?? null) : null;
  const name = !chart.upcoming && chart.name.startsWith("Avg ") ? "Avg to date" : chart.name;
  const gap =
    refAt === undefined || spentAt === null ? null : differenceCents(spentAt, refAt, money.whole);
  const gapRow =
    gap === null ? [] : [{ label: "Difference", value: money.formatSigned(gap), gapCents: gap }];
  const row = (label: string, cents: number | null | undefined): TipRow[] =>
    cents === null || cents === undefined ? [] : [{ label, value: money.formatNet(cents) }];
  return {
    date: hoverLabel(period, hover, chart.today),
    rows: [
      ...(difference ? gapRow : []),
      ...row("Spent", spentAt),
      ...row("Projected", projectedAt),
      ...row(name, refAt),
      ...(difference ? [] : gapRow),
    ],
  };
};

export const chartEnds = (chart: {
  difference: boolean;
  name: string;
  current: number[];
  reference: number[];
  projection: number[] | null;
  planCents: number | null;
  reserveCents: number | null;
  partial: boolean;
  upcoming: boolean;
}): {
  name: string;
  cents: number;
  on: "reference" | "projection" | "spent" | "plan";
  waiting?: true;
}[] => {
  if (chart.difference) return [];
  const referenceTotal = chart.reference.at(-1) ?? 0;
  const projected = chart.projection?.at(-1) ?? null;
  const reserve = chart.reference.length === 0 ? (chart.reserveCents ?? 0) : 0;
  return [
    ...(referenceTotal > 0
      ? [{ name: chart.name, cents: referenceTotal, on: "reference" as const }]
      : reserve > 0
        ? [{ name: chart.name, cents: reserve, on: "reference" as const, waiting: true as const }]
        : []),
    ...(projected !== null
      ? [{ name: "Projected", cents: projected, on: "projection" as const }]
      : []),
    ...(!chart.partial && !chart.upcoming
      ? [{ name: "Spent", cents: chart.current.at(-1) ?? 0, on: "spent" as const }]
      : []),
    ...(chart.planCents !== null
      ? [{ name: "Plan", cents: chart.planCents, on: "plan" as const }]
      : []),
  ];
};

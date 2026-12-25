import {
  type Direction,
  monthBarFigures,
  monthOf,
  personFigures,
  personRows,
  personSummary,
} from "@finances/core";
import { type Params, prepare, text, type View } from "./context.ts";
import { monthLabel } from "./dates.ts";
import { heldRows, newestFirst, objectRows } from "./merchant.ts";

const WORD = { in: "In", out: "Out" };

export const personPage: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { today, money } = view;
  const id = text(params, "id") ?? "";
  const snapshot = { ...view.snapshot, transactions: heldRows(context, view) };
  const rows = personRows(snapshot, id);
  if (rows.length === 0) return { id, missing: "Person not found" };
  const summary = personSummary(snapshot, id, today);
  const direction = (text(params, "direction") as Direction | null) ?? summary.leading;
  const signed = (cents: number) => money.formatNet(direction === "in" ? -cents : cents);
  const cents = summary.months.map((m) => (direction === "in" ? m.inCents : m.outCents));
  const average = direction === "in" ? summary.averageInCents : summary.averageOutCents;
  const sizes = monthBarFigures({ cents, avgCents: average ?? 0 });
  const shown = (label: string, value: number) => ({
    label,
    value: money.formatNet(value),
    tone: value < 0 ? ("in" as const) : null,
  });
  const figures = personFigures(summary, money.whole);
  const totals = [
    shown("In 12 months", -figures.inCents),
    shown("Out 12 months", figures.outCents),
  ];
  const [side, other] = summary.sides;
  const both = other !== undefined;
  const single = side && !both ? totals[side === "in" ? 0 : 1] : undefined;
  return {
    id,
    missing: null,
    name: id,
    figure: single ?? shown("Net 12 months", figures.netCents),
    totals: both ? totals : [],
    direction,
    directions: both ? summary.sides.map((key) => ({ key, label: WORD[key] })) : [],
    chart: {
      title: "Last 12 months",
      rhythm: false,
      average: average === null ? null : { label: "Average", value: signed(average) },
      averageAt: average === null ? null : sizes.avg,
      planAt: null,
      bars: summary.months.map((m, i) => ({
        key: m.month,
        label: monthLabel(m.month),
        value: signed(cents[i] ?? 0),
        short: monthLabel(m.month).slice(0, 1),
        height: sizes.bars[i] ?? 0,
        outline: 0,
        over: average !== null && (sizes.over[i] ?? false),
        selected: m.month === monthOf(today),
      })),
    },
    visits: newestFirst(rows).map(objectRows(view, rows)),
  };
};

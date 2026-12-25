import {
  type Direction,
  monthBarFigures,
  monthOf,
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
  const sizes = monthBarFigures({ cents, avgCents: average });
  return {
    id,
    missing: null,
    name: id,
    figure: {
      label: "Net 12 months",
      value: money.formatNet(summary.netCents),
      tone: summary.netCents < 0 ? ("in" as const) : null,
    },
    totals: [
      {
        label: "In 12 months",
        value: money.formatNet(-summary.inCents),
        tone: summary.inCents > 0 ? ("in" as const) : null,
      },
      { label: "Out 12 months", value: money.formatNet(summary.outCents), tone: null },
    ],
    direction,
    directions: (["in", "out"] as const).map((key) => ({ key, label: WORD[key] })),
    chart: {
      title: "Last 12 months",
      rhythm: false,
      average: { label: "Average", value: signed(average) },
      averageAt: sizes.avg,
      planAt: null,
      bars: summary.months.map((m, i) => ({
        key: m.month,
        label: monthLabel(m.month),
        value: signed(cents[i] ?? 0),
        short: monthLabel(m.month).slice(0, 1),
        height: sizes.bars[i] ?? 0,
        outline: 0,
        over: sizes.over[i] ?? false,
        selected: m.month === monthOf(today),
      })),
    },
    visits: newestFirst(rows).map(objectRows(view, rows)),
  };
};

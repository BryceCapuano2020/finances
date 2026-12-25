import { monthBarFigures, monthOf, ruleActivity } from "@finances/core";
import { type Params, prepare, text, type View } from "../context.ts";
import { monthLabel } from "../dates.ts";
import { objectRows } from "../merchant.ts";
import { matchesLabel, thenView, whenView } from "./describe.ts";

export const rulePage: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today } = view;
  const id = text(params, "id") ?? "";
  const rule = snapshot.rules.find((r) => r.id === id);
  if (!rule) return { id, missing: "Rule not found" };
  const { rows, months, average, since } = ruleActivity(snapshot, id, today);
  const when = whenView(rule, snapshot.accounts);
  const condition = [when.lead, when.main].filter(Boolean).join(" ");
  const sizes = monthBarFigures({ cents: months.map((m) => m.count), avgCents: average });
  return {
    id,
    missing: null,
    title: condition.charAt(0).toUpperCase() + condition.slice(1),
    when: when.extras.length ? when : null,
    // biome-ignore lint/suspicious/noThenProperty: "When" and "Then" are the two halves of a rule
    then: thenView(rule, snapshot.categories, snapshot.tags ?? []),
    figure: { label: matchesLabel(since), value: String(rows.length) },
    chart: {
      title: "Last 12 months",
      average: { label: "Average", value: String(average) },
      averageAt: sizes.avg,
      bars: months.map((m, i) => ({
        key: m.month,
        label: monthLabel(m.month),
        value: String(m.count),
        short: monthLabel(m.month).slice(0, 1),
        height: sizes.bars[i] ?? 0,
        selected: m.month === monthOf(today),
      })),
    },
    visits: rows.map(objectRows(view, rows)),
  };
};

import { monthBarFigures, monthOf, ruleActivity, ruleAverageMonth } from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { type Params, prepare, text, type View } from "../context.ts";
import { monthLabel } from "../dates.ts";
import { objectRows } from "../merchant.ts";
import { matchesLabel, thenView, whenView } from "./describe.ts";

const SHOWN = 10;

export const rulePage: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today } = view;
  const id = text(params, "id") ?? "";
  const rule = snapshot.rules.find((r) => r.id === id);
  if (!rule) return { id, missing: "Rule not found" };
  const activity = ruleActivity(snapshot, id, today);
  const { rows, months, since } = activity;
  const average = ruleAverageMonth(activity, today);
  const when = whenView(rule, snapshot.accounts);
  const condition = [when.lead, when.main].filter(Boolean).join(" ");
  const then = thenView(rule, snapshot.categories, snapshot.tags ?? []);
  const category = snapshot.categories.find((c) => c.id === then.category?.id);
  const sizes = monthBarFigures({ cents: months.map((m) => m.count), avgCents: average ?? 0 });
  const all = params.all === true;
  return {
    id,
    missing: null,
    title: condition.charAt(0).toUpperCase() + condition.slice(1),
    icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
    when: when.extras.length ? when : null,
    // biome-ignore lint/suspicious/noThenProperty: "When" and "Then" are the two halves of a rule
    then,
    figure: { label: matchesLabel(since), value: String(rows.length), tone: null },
    chart: rows.length
      ? {
          title: "Last 12 months",
          rhythm: false,
          average: average === null ? null : { label: "Average month", value: String(average) },
          averageAt: average === null ? null : sizes.avg,
          planAt: null,
          bars: months.map((m, i) => ({
            key: m.month,
            label: monthLabel(m.month),
            value: String(m.count),
            short: monthLabel(m.month).slice(0, 1),
            height: sizes.bars[i] ?? 0,
            outline: 0,
            over: average !== null && (sizes.over[i] ?? false),
            selected: m.month === monthOf(today),
          })),
        }
      : null,
    empty: rows.length ? null : "None",
    more: !all && rows.length > SHOWN,
    visits: (all ? rows : rows.slice(0, SHOWN)).map(objectRows(view, rows)),
  };
};

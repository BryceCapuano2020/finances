import {
  categoryRuleId,
  dayTotals,
  listedRows,
  matchesRule,
  merchantAverageCents,
  merchantMonthly,
  merchantRows,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
  merchantWeekdayAverageCents,
  monthBarFigures,
  monthOf,
  parentId,
  type Transaction,
} from "@finances/core";
import { iconFor } from "./category-icon.ts";
import {
  type Params,
  type Prepared,
  prepare,
  text,
  type View,
  type ViewContext,
} from "./context.ts";
import { monthLabel } from "./dates.ts";
import { heroChip } from "./hero.ts";
import { ruleFromTransaction } from "./review/rule.ts";
import { titles } from "./row.ts";
import { listRows } from "./transactions.ts";

export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const objectRows = (view: Prepared, counted: readonly Transaction[]) => {
  const { snapshot, money } = view;
  const row = listRows(view, new Set());
  const shown = dayTotals(snapshot, counted, { whole: money.whole });
  return (tx: Transaction) => ({
    ...row(tx, { shown: shown.rows, partial: shown.partial }),
    opens: parentId(tx.id),
  });
};

export const newestFirst = <T extends { date: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => b.date.localeCompare(a.date));

const barsOf = (view: Prepared, name: string, rhythm: boolean) => {
  const { snapshot, today, money } = view;
  if (rhythm)
    return merchantWeekday(snapshot, name, today).map((d) => ({
      key: String(d.weekday),
      label: WEEKDAY_NAMES[d.weekday] ?? "",
      value: money.formatNet(d.cents),
      cents: d.cents,
    }));
  return merchantMonthly(snapshot, name, today).map((m) => ({
    key: m.month,
    label: monthLabel(m.month),
    value: money.formatNet(m.cents),
    cents: m.cents,
  }));
};

const chartOf = (view: Prepared, name: string, rhythm: boolean, projectedCents: number) => {
  const { snapshot, today, money } = view;
  const bars = barsOf(view, name, rhythm);
  const average = rhythm
    ? merchantWeekdayAverageCents(snapshot, name, today)
    : merchantAverageCents(snapshot, name, today);
  const sizes = monthBarFigures({
    cents: bars.map((b) => b.cents),
    avgCents: average,
    projectedCents: rhythm ? undefined : projectedCents,
  });
  const current = rhythm ? null : monthOf(today);
  return {
    title: rhythm ? "Weekly rhythm" : "Last 12 months",
    rhythm,
    average: { label: "Average", value: money.formatDollars(average) },
    averageAt: sizes.avg,
    planAt: null,
    bars: bars.map(({ cents: _, ...bar }, i) => ({
      ...bar,
      short: bar.label.slice(0, 1),
      height: sizes.bars[i] ?? 0,
      outline: bar.key === current ? (sizes.outlines[i] ?? 0) : 0,
      over: sizes.over[i] ?? false,
      selected: bar.key === current,
    })),
  };
};

export const heldRows = ({ snapshot, older }: ViewContext, view: Prepared): Transaction[] => {
  const loaded = new Set(snapshot.transactions.map((t) => t.id));
  return [...view.snapshot.transactions, ...(older ?? []).filter((t) => !loaded.has(t.id))];
};

export const merchantPage: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today, money } = view;
  const id = text(params, "id") ?? "";
  const held = heldRows(context, view);
  const mine = listedRows(snapshot, held).filter((t) => (t.sourceMerchant ?? t.merchant) === id);
  const [latest] = newestFirst(mine);
  if (!latest) return { id, missing: "Merchant not found" };
  const ids = new Set(mine.map((t) => t.id));
  const byId = new Map(held.map((t) => [t.id, t]));
  const paybacks = (snapshot.paybackLinks ?? [])
    .filter((l) => l.confirmed && (ids.has(l.chargeId) || ids.has(l.paybackId)))
    .flatMap((l) => {
      const other = byId.get(ids.has(l.chargeId) ? l.paybackId : l.chargeId);
      return other ? [{ linkId: l.id, other }] : [];
    });
  const row = objectRows(view, [...new Set([...mine, ...paybacks.map((p) => p.other)])]);
  const topId = merchantTopCategoryId(merchantRows(snapshot), id);
  const top = snapshot.categories.find((c) => c.id === topId);
  const ruleId = categoryRuleId(snapshot.rules, latest);
  const rule = snapshot.rules.find((r) => r.id === ruleId);
  const name = titles(view.accounts)(latest);
  const versus = merchantVersusUsual(snapshot, id, today);
  const chip = versus.complete ? heroChip(money, versus.gapCents, versus.usualToDateCents) : null;
  const category = snapshot.categories.find((c) => c.id === latest.categoryId);
  const body = category && !latest.splits?.length ? ruleFromTransaction(latest, category.id) : null;
  const covered =
    category &&
    snapshot.rules.some((r) => r.actions.setCategoryId === category.id && matchesRule(r, latest));
  const preview = body ? { id: "preview", ...body } : null;
  return {
    id,
    missing: null,
    name: name.title,
    renames: name.venmo ? null : latest.merchant,
    logoUrl: mine.find((t) => t.logoUrl)?.logoUrl ?? null,
    icon: top ? iconFor(snapshot.categories, top.name, top.group) : null,
    figure: {
      label: "Spent this month",
      value: money.formatNet(merchantSpentCents(snapshot, id, today)),
      tone: merchantSpentCents(snapshot, id, today) < 0 ? ("in" as const) : null,
    },
    chip: chip ? { ...chip, versus: "usual to date" } : null,
    category: top ? { id: top.id, name: top.name } : null,
    rule: rule ? { id: rule.id, label: "Set by rule" } : null,
    offer:
      preview && category && !covered
        ? {
            transactionId: latest.id,
            label: `Always categorize ${name.title} as ${category.name}`,
            matches: `Matches ${snapshot.transactions.filter((t) => matchesRule(preview, t)).length}`,
          }
        : null,
    chart: chartOf(view, id, params.rhythm === true, versus.usualMonthCents),
    paybacks: paybacks.map((p) => ({ ...row(p.other), id: p.linkId })),
    visits: newestFirst(mine).map(row),
  };
};

import {
  type Category,
  categoryActivity,
  categoryBarsEnd,
  categoryMonthly,
  categoryPace,
  categoryTopMerchants,
  dayTotals,
  fitCategory,
  type IsoMonth,
  isIsoMonth,
  type MerchantSpend,
  merchantsLackRows,
  merchantTrends,
  monthBarFigures,
  monthEnd,
  monthOf,
  withDefaults,
  writtenGroup,
} from "@finances/core";
import { exactCents } from "./budget-cells.ts";
import { overLabel } from "./budget-rows-text.ts";
import { categoryIconKey, iconFor } from "./category-icon.ts";
import { sortCategories } from "./category-order.ts";
import { type Params, prepare, text, type View } from "./context.ts";
import { longDay, monthLabel } from "./dates.ts";
import { groupByDay } from "./group-by-day.ts";
import { heroChip } from "./hero.ts";
import { longerRows } from "./longer-rows.ts";
import { newestFirst, objectRows } from "./merchant.ts";
import { inTone } from "./row.ts";

const norm = (value: string) => value.trim().toLowerCase();

export const mergeTargets = (from: Category, categories: Category[]): Category[] =>
  sortCategories(categories.filter((c) => c.id !== from.id && c.kind === from.kind));

export const duplicateOf = (draft: Category, categories: Category[]): string | null =>
  categories.find(
    (c) =>
      c.id !== draft.id && norm(c.name) === norm(draft.name) && norm(c.group) === norm(draft.group),
  )?.group ?? null;

export const settleDraft = (draft: Category, categories: Category[]): Category => {
  const fitted = fitCategory(draft);
  const before = categories.find((c) => c.id === fitted.id);
  const renamed = before !== undefined && before.name !== fitted.name.trim();
  return {
    ...fitted,
    name: fitted.name.trim(),
    group: writtenGroup(fitted.group, categories),
    emoji:
      renamed && fitted.emoji === "" ? categoryIconKey(before.name, before.group) : fitted.emoji,
  };
};

export const categoryDraft: View = ({ snapshot }, params: Params = {}) => {
  const draft = params.draft as Category;
  const taken = duplicateOf(draft, snapshot.categories);
  return {
    taken: taken === null ? null : `Already in ${taken}`,
    valid: draft.name.trim() !== "" && draft.group.trim() !== "" && taken === null,
  };
};

const VARIABILITY = [
  { value: "fixed", label: "Fixed" },
  { value: "flexible", label: "Flex" },
  { value: "non_monthly", label: "Non-monthly" },
];

export const categoryPage: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today, money } = view;
  const id = text(params, "id") ?? "";
  const category = snapshot.categories.find((c) => c.id === id);
  if (!category) return { id, missing: "Category not found" };
  const current = monthOf(today);
  const asked = text(params, "month");
  const end = text(params, "historyFrom") ? categoryBarsEnd(current, asked) : current;
  const months = categoryMonthly(snapshot, id, end, asked);
  const month: IsoMonth =
    asked && isIsoMonth(asked) && months.some((m) => m.month === asked) ? asked : current;
  const pace = categoryPace(snapshot, id, month, today);
  const sizes = monthBarFigures({
    cents: months.map((m) => m.cents),
    avgCents: pace.avgKnown ? pace.avgMonthCents : null,
    planCents: pace.plannedCents,
  });
  const ranked = longerRows(view, params, merchantsLackRows(snapshot, month));
  const merchants = categoryTopMerchants(ranked.view.snapshot, id, month);
  const trends =
    withDefaults(snapshot.preferences ?? {}).merchantSpark && !ranked.loading && !ranked.failed
      ? merchantTrends(ranked.view.snapshot, id, month)
      : null;
  const merchant = (m: MerchantSpend) => ({
    id: m.id,
    name: m.name,
    amount: money.formatDollars(m.cents),
    trend: trends ? (trends.get(m.id) ?? []) : null,
    trendLabel: `${m.name} spending by month`,
  });
  const rows = newestFirst(categoryActivity(snapshot, id, `${month}-01`, monthEnd(month)));
  const row = objectRows(view, rows);
  const shown = dayTotals(snapshot, rows, { whole: money.whole });
  const average = pace.avgKnown ? money.formatDollars(pace.avgMonthCents) : "-";
  const chip = pace.against === "avg" ? heroChip(money, pace.gapCents, pace.avgToDateCents) : null;
  const targets = mergeTargets(category, snapshot.categories);
  return {
    id,
    missing: null,
    name: category.name,
    group: category.group,
    icon: iconFor(snapshot.categories, category.name, category.group),
    month,
    figure: {
      label: month === current ? "Spent this month" : `Spent ${monthLabel(month)}`,
      value: money.formatNet(pace.spentCents),
      tone: inTone(pace.spentCents < 0),
    },
    over:
      pace.against === "plan" && pace.gapCents > 0
        ? overLabel(money, exactCents, pace.gapCents)
        : null,
    chip: chip ? { ...chip, versus: "avg to date" } : null,
    plan: {
      label: "Plan",
      value:
        month < current || pace.plannedCents > 0 ? money.formatDollars(pace.plannedCents) : "Set",
      cents: pace.plannedCents,
      readOnly: month < current,
    },
    average: { label: "Average month", value: average },
    chart: {
      title: `Last ${months.length} months`,
      rhythm: false,
      average: { label: "Average", value: average },
      averageAt: sizes.avg,
      planAt: pace.plannedCents > 0 ? sizes.plan : null,
      bars: months.map((m, i) => ({
        key: m.month,
        label: monthLabel(m.month),
        value: money.formatNet(m.cents),
        short: monthLabel(m.month).slice(0, 1),
        height: sizes.bars[i] ?? 0,
        outline: 0,
        over: sizes.over[i] ?? false,
        selected: m.month === month,
      })),
    },
    topMonth: {
      title: `Top merchants ${monthLabel(month)}`,
      rows: merchants.month.length > 1 ? merchants.month.map(merchant) : [],
    },
    topYear: {
      title: "Top merchants 12 months",
      rows: ranked.loading || ranked.failed ? [] : merchants.year.map(merchant),
      loading: ranked.loading,
      failed: ranked.failed ? "Could not load the top merchants" : null,
    },
    longer: ranked.wanted,
    empty: rows.length === 0 ? "None this month" : null,
    days: groupByDay(rows).map((g) => {
      const total = rows.filter((t) => t.date === g.date).length > 1 ? shown.totals.get(g.date) : 0;
      return {
        date: g.date,
        title: longDay(g.date, view.today),
        total: total ? money.formatNet(total) : null,
        rows: g.items.map(row),
      };
    }),
    edit: {
      draft: category,
      groups: [...new Set(snapshot.categories.map((c) => c.group))],
      kinds: [
        { value: "expense", label: "Expense" },
        { value: "income", label: "Income" },
        { value: "transfer", label: "Transfer" },
      ],
      variability: VARIABILITY,
      targets: targets.map((c) => ({ id: c.id, name: c.name, group: c.group })),
    },
  };
};

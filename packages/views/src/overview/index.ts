import {
  breakdownView,
  clampPeriod,
  gapChart,
  gapSeries,
  heldAxis,
  longerStart,
  monthBarFigures,
  monthOf,
  neverPostedIds,
  type Period,
  type PeriodBreakdown,
  type PeriodKind,
  paceChart,
  parsePeriod,
  periodCompareAvailability,
  periodContains,
  periodLimits,
  periodParam,
  periodThrough,
  recentTransactions,
  reviewQueue,
  type Snapshot,
  shiftPeriod,
  stepAllowed,
  type Transaction,
  withDefaults,
  yearView,
} from "@finances/core";
import { iconFor } from "../category-icon.ts";
import { compareOptions, parseCompareTo } from "../compare.ts";
import { type Params, type Prepared, prepare, text, type View } from "../context.ts";
import { longDay, mondayRow } from "../dates.ts";
import { groupByDay } from "../group-by-day.ts";
import { CHARTS, comparedRows, type Longer, tintFor } from "../hero.ts";
import { indexTicks, tickLabel } from "../hero-hover.ts";
import { linkMonth, PERIOD_KINDS, periodLabel, withKind } from "../period.ts";
import { presentAccounts } from "../present-accounts.ts";
import { inTone, type Text, titles, toneName } from "../row.ts";
import { listRows } from "../transactions.ts";
import {
  calendarDayData,
  calendarDays,
  datesOf,
  dayLabel,
  MAX_BILL_ICONS,
  transferDays,
  WEEKDAYS,
} from "./calendar.ts";
import { type DayData, dayHolds, dayParts, dayRowAmount } from "./day.ts";
import { chartEnds, type HeroModel, heroAt, heroModel, tipRows } from "./hero.ts";
import { shadeAreas } from "./shade.ts";
import { changeRows, yearBars, yearFigures } from "./year.ts";

const X_TICKS = 4;

const KIND_LABELS: Record<PeriodKind, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  year: "Year",
};

const rowsOf = (view: Prepared) => {
  const { snapshot, money } = view;
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const unposted = neverPostedIds(snapshot);
  const inReview = new Set(reviewQueue(snapshot).map((i) => i.transaction.id));
  const row = listRows(view, inReview);
  const heading = { shown: new Map<string, number>(), partial: new Set<string>() };
  return (tx: Transaction, cents?: number, muted = false) => {
    const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
    const amount = dayRowAmount(money, tx, category, cents);
    const quiet = muted || unposted.has(tx.id);
    const shared = row(tx, heading);
    return {
      ...shared,
      tags: shared.tags.filter((tag) => tag === "Never posted" || tag === "Pending"),
      amount: { text: amount.text, tone: quiet ? ("muted" as const) : toneName(amount.tone) },
      net: null,
    };
  };
};

type Row = ReturnType<typeof rowsOf>;

const periodBar = (
  { today }: Prepared,
  period: Period,
  limits: ReturnType<typeof periodLimits>,
) => {
  const step = (by: number) =>
    stepAllowed(period, by, limits) ? periodParam(shiftPeriod(period, by)) : null;
  return {
    kind: period.kind,
    label: periodLabel(period),
    param: periodParam(period),
    previous: step(-1),
    next: step(1),
    kinds: PERIOD_KINDS.map((kind) => ({
      kind,
      label: KIND_LABELS[kind],
      param: periodParam(clampPeriod(withKind(period, kind, today), limits)),
      selected: kind === period.kind,
    })),
  };
};

const headline = ({ money }: Prepared, model: HeroModel) => {
  const lead = heroAt(money, model, null);
  const flexible = model.difference ? null : model.strip.flexible;
  return {
    label: lead.label,
    value: lead.value,
    tone: inTone(lead.moneyIn),
    of: flexible?.ofLabel ?? null,
    flexible:
      !flexible || flexible.usedFraction === null
        ? null
        : {
            usedFraction: flexible.usedFraction,
            monthFraction: flexible.monthFraction,
            tone: flexible.over ? ("over" as const) : ("accent" as const),
            leftLabel: flexible.leftLabel,
            daysLabel: flexible.daysLabel,
          },
  };
};

const chartView = (
  { money, today }: Prepared,
  period: Period,
  model: HeroModel,
  gapShading: boolean,
) => {
  const { cmp, reference, projection, planCents, difference, upcoming, name } = model;
  const current = cmp.current;
  const length = Math.max(reference.length, current.length, 2);
  const gap = difference ? gapSeries(current, reference, projection !== null) : null;
  const flat = gap && gapChart(gap.line, gap.projection, length);
  const { reserveCents } = model;
  const axis = heldAxis([...current, ...(projection ?? [])], reference, reserveCents, planCents);
  const drawn = paceChart({ current, reference, projection, axis, planCents });
  const from = Math.max(0, model.first - 1);
  const points = Array.from({ length: Math.max(0, length - 1 - from) }, (_, i) => {
    const index = from + 1 + i;
    const chart = { period, current, reference, projection, name, upcoming, difference, today };
    const tip = tipRows(money, chart, index);
    const { label: title, value, moneyIn } = heroAt(money, model, index);
    return {
      index,
      headline: { label: title, value, tone: inTone(moneyIn) },
      date: tip.date,
      rows: tip.rows.map(({ label, value }) => ({ label, value })),
    };
  });
  const label = `Spent and ${name}`;
  const shownNow = points.findLast((p) => p.index <= current.length - 1);
  const spoken = [
    label,
    ...(shownNow ? [shownNow.date, ...shownNow.rows.map((r) => `${r.label} ${r.value}`)] : []),
    ...(planCents === null || difference ? [] : [`Plan ${money.formatDollars(planCents)}`]),
  ].join(", ");
  return {
    label,
    spoken,
    mode: model.chart,
    waiting: model.waiting,
    note: model.note,
    versus: model.versus,
    referenceName: name,
    current,
    reference: difference ? [] : reference,
    shade:
      gapShading && period.kind === "month" && !difference
        ? shadeAreas(current, reference, from)
        : [],
    projection,
    line: gap?.line ?? current,
    projected: gap ? gap.projection : projection,
    low: flat ? (flat.ticks[0]?.cents ?? 0) : drawn.bottom,
    high: flat ? (flat.ticks.at(-1)?.cents ?? 0) : drawn.top,
    xTicks: indexTicks(length - 1, X_TICKS).map((index) => ({
      index,
      label: tickLabel(period, index),
    })),
    planCents,
    first: model.first,
    partial: periodThrough(period, today) === today && periodContains(period, today),
    yTicks: difference
      ? []
      : drawn.ticks.map((t) => ({ cents: t.cents, label: money.formatNet(t.cents) })),
    ends: chartEnds({
      difference,
      name,
      current,
      reference,
      projection,
      planCents,
      reserveCents,
      partial: periodContains(period, today),
      upcoming,
    }).flatMap((e) =>
      e.waiting
        ? []
        : [
            {
              on: e.on,
              name: e.name,
              cents: e.cents,
              value: e.on === "plan" ? money.formatDollars(e.cents) : money.formatNet(e.cents),
            },
          ],
    ),
    points,
  };
};

const breakdown = (view: Prepared, period: Period) => {
  const { snapshot, money } = view;
  const { slices, totalCents } = breakdownView(snapshot, period.start, period.end, {
    whole: money.whole,
  });
  if (slices.length === 0) return null;
  const title = titles(view.accounts);
  const amount = (cents: number): Text => ({
    text: money.formatNet(cents),
    tone: inTone(cents < 0),
  });
  const rows = (list: Transaction[]) =>
    list.map((t) => ({
      id: t.id,
      ...title(t),
      amount: {
        text: money.formatSigned(money.rowShown(t.amountCents)),
        tone: inTone(t.amountCents > 0),
      },
    }));
  const slice = (s: PeriodBreakdown["slices"][number]) => ({
    categoryId: s.categoryId,
    name: s.name,
    icon: iconFor(snapshot.categories, s.name, s.group),
    fill: s.fill,
    amount: amount(s.cents),
  });
  return {
    total: money.formatNet(totalCents),
    rows: slices.map((s) => ({
      ...slice(s),
      tint: tintFor(s.rank, slices.length),
      rows: !s.categoryId && s.rows ? rows(s.rows) : [],
      inside:
        !s.categoryId && s.inside
          ? s.inside.map((c) => ({ ...slice(c), rows: c.rows ? rows(c.rows) : [] }))
          : [],
    })),
  };
};

const dayList = ({ snapshot, today, money }: Prepared, data: DayData, row: Row, date: string) => {
  const day = dayParts(money, data, date);
  return {
    date,
    title: longDay(date, today),
    total: day.total,
    empty: day.empty ? "No transactions" : null,
    rows: day.rows.map((t) => row(t, money.rowShown(t.amountCents))),
    notSpending:
      day.rest.length + day.bills.length + day.transfers.length === 0
        ? null
        : {
            label: "Not spending",
            rows: day.rest.map((t) => row(t)),
            bills: day.bills.map((b) => {
              const category = data.categories.get(b.categoryId ?? "");
              return {
                billId: b.billId,
                month: monthOf(date),
                name: b.name,
                tag: "Due",
                amount: money.formatCents(b.amountCents),
                icon: iconFor(snapshot.categories, category?.name ?? b.name, category?.group ?? ""),
              };
            }),
            transfers:
              day.transfers.length === 0
                ? null
                : {
                    label: "Transfers",
                    count: day.transfers.length,
                    total: day.transfersTotal,
                    rows: day.transfers.map((t) => row(t)),
                  },
          },
  };
};

const calendar = (view: Prepared, period: Period, dayParam: string | null) => {
  const { snapshot, today, money } = view;
  const { monthDays, days, firstDate, lastDate } = calendarDays(snapshot, period, today, money);
  const monthly = period.kind === "month";
  const selected = monthly ? (monthDays.find((d) => d.date === dayParam)?.date ?? null) : null;
  const hasTransfers = transferDays(
    snapshot,
    days[0]?.date ?? firstDate,
    days.at(-1)?.date ?? lastDate,
  );
  const listed = monthly ? (selected ? [selected] : []) : datesOf(period);
  const data = calendarDayData(snapshot, days, listed, firstDate, today, money);
  const row = rowsOf(view);
  const recent = recentTransactions(snapshot, period);
  return {
    grid: {
      weekdays: WEEKDAYS,
      leading: mondayRow(days[0]?.date ?? firstDate),
      days: days.map((d) => ({
        date: d.date,
        number: Number(d.date.slice(8)),
        label: dayLabel(money, d, today),
        amount:
          d.spentCents > 0
            ? { text: money.formatDollars(d.spentCents), tone: null }
            : d.spentCents < 0
              ? { text: money.formatNet(d.spentCents), tone: "in" as const }
              : null,
        due: d.isFuture && d.bills.length > 0 ? money.formatDollars(d.futureBillCents) : null,
        billIcons: d.bills.slice(0, MAX_BILL_ICONS).map((b) => {
          const category = data.categories.get(b.categoryId ?? "");
          return iconFor(snapshot.categories, category?.name ?? b.name, category?.group ?? "");
        }),
        transfers: hasTransfers(d.date),
        shade: d.shade,
        today: d.isToday,
        future: d.isFuture,
        selected: monthly ? d.date === selected : periodContains(period, d.date),
      })),
    },
    recent:
      monthly && !selected
        ? groupByDay(recent).map((g) => ({
            date: g.date,
            title: g.date === today ? "Today" : longDay(g.date, today),
            rows: g.items.map((t) =>
              row(
                t,
                money.rowShown(t.amountCents),
                data.kinds.get(t.categoryId ?? "") === "transfer",
              ),
            ),
          }))
        : [],
    days: (monthly ? listed : listed.filter((date) => dayHolds(data, date))).map((date) =>
      dayList(view, data, row, date),
    ),
  };
};

const yearSection = (
  { snapshot, today, historyFrom, money }: Prepared,
  period: Period,
  limits: ReturnType<typeof periodLimits>,
) => {
  const year = Number(period.start.slice(0, 4));
  const selected = period.kind === "month" ? monthOf(period.start) : undefined;
  const view = yearView(snapshot, year, today, historyFrom, selected, { whole: money.whole });
  const sizes = monthBarFigures({
    cents: view.months.map((m) => m.cents),
    avgCents: view.avgKnown ? view.avgCents : null,
    projectedCents: view.avgCents,
  });
  return {
    title: String(year),
    figures: yearFigures(money, view, period.kind === "year"),
    avgCents: view.avgCents,
    avgAt: view.avgKnown ? sizes.avg : null,
    current: monthOf(today).startsWith(String(year)) ? monthOf(today) : null,
    selected: selected ?? null,
    bars: yearBars(money, view.months, view.dataFrom).map((bar, i) => ({
      ...bar,
      height: sizes.bars[i] ?? 0,
      outline: sizes.outlines[i] ?? 0,
      over: sizes.over[i] ?? false,
      off: `${bar.key}-31` < limits.first || `${bar.key}-01` > limits.last,
    })),
    changesAgainst: `vs ${year - 1}`,
    changes: changeRows(money, view.changes),
  };
};

export const overview: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today, historyFrom, money } = view;
  const limits = periodLimits(snapshot, today);
  const held = params.period as Period | undefined;
  const asked = text(params, "p") ?? (held ? periodParam(held) : null);
  const period = clampPeriod(parsePeriod(asked, today), limits);
  const preferences = withDefaults(snapshot.preferences ?? {});
  const longer = params.longer as Longer;
  const asks = text(params, "cmp") ?? preferences.compareTo;
  const wanted = parseCompareTo(asks, { usual: true, previous: true, lastYear: true });
  const compared = comparedRows(
    snapshot,
    period,
    today,
    historyFrom,
    typeof longer === "object" ? presentAccounts(longer as Snapshot) : longer,
    wanted,
  );
  const available = periodCompareAvailability(compared.snapshot, period, today, compared.since);
  const to = parseCompareTo(asks, available);
  const picked = preferences.spendingChart;
  const model = heroModel(snapshot, period, today, {
    to,
    wanted,
    compared,
    picked,
    historyFrom,
    money,
  });
  const { bills, reviewCount, reviewLabel } = model.strip;
  return {
    period: periodBar(view, period, limits),
    linkMonth: linkMonth(period, today),
    upcoming: model.upcoming ? "Upcoming" : null,
    longer: compared.reads ? { from: longerStart(today) } : null,
    headline: headline(view, model),
    bills: bills && {
      label: "Bills remaining",
      value: money.formatDollars(bills.leftCents),
    },
    review: { count: reviewCount, label: reviewLabel },
    customize: {
      charts: CHARTS.map((c) => ({ ...c, selected: c.value === picked })),
      compare: compareOptions(period.kind).map((o) => ({
        ...o,
        selected: o.value === to,
        available: available[o.value],
      })),
    },
    chart: chartView(view, period, model, preferences.gapShading),
    breakdown: breakdown(view, period),
    calendar: period.kind === "year" ? null : calendar(view, period, text(params, "day")),
    year: yearSection(view, period, limits),
  };
};

import {
  type ActivitySort,
  activityOrder,
  cashFlowViews,
  categoryActivity,
  clampPeriod,
  type FlowNodeView,
  lacksRowsSince,
  type Period,
  parentId,
  parsePeriod,
  periodContains,
  periodLimits,
  periodParam,
  type Transaction,
  upcomingCategoryBills,
} from "@finances/core";
import {
  avgLabel as avgLabelOf,
  columnSpans,
  linkKey,
  type Measure,
  nodeTone,
  pathKeys,
  SORT_LABELS,
  tableOrder,
  visibleFlow,
  widestWord,
  wrapName,
} from "./cash-flow-chart.ts";
import { incomeActivity } from "./cash-flow-income.ts";
import { layoutSankey, type PlacedNode } from "./cash-flow-layout.ts";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { shortDate } from "./dates.ts";
import { longerRows } from "./longer-rows.ts";
import { linkMonth, periodLabel } from "./period.ts";
import { inTone, type Tone } from "./row.ts";
import { listRows } from "./transactions.ts";

const NODE = 8;
const LABEL_GAP = 5;
const LABEL_PAD = 1;
const CAP_SHARE = 0.28;
const BASE_HEIGHT = 420;
const SLOT = 50;
const GAP = 14;
const DEFAULT_WIDTH = 358;
const CHAR = 6.2;
const BOLD_CHAR = 6.8;

const measure: Measure = (s) => s.length * CHAR;
const bold: Measure = (s) => s.length * BOLD_CHAR;

type Money = Prepared["money"];

const amountOf = (money: Money, n: FlowNodeView, cents: number): string =>
  n.kind === "netIn"
    ? money.formatNet(-cents)
    : n.kind === "saved"
      ? money.formatSigned(cents)
      : money.formatBalance(cents);

const tableAmount = (money: Money, n: FlowNodeView, cents: number): string =>
  n.kind === "netIn"
    ? money.formatNet(-cents)
    : n.kind === "saved"
      ? money.formatSigned(cents)
      : n.kind === "income"
        ? money.formatBalance(cents)
        : money.formatNet(cents);

const opensAs = (n: FlowNodeView): "group" | "panel" | null =>
  n.kind === "group"
    ? "group"
    : n.kind === "category" || n.kind === "netIn" || n.kind === "income"
      ? "panel"
      : null;

const colorOf = (kind: FlowNodeView["kind"], tone: "over" | "under" | null) =>
  tone === "under" || kind === "income" || kind === "saved"
    ? ("in" as const)
    : kind === "netIn" || kind === "fromSavings"
      ? ("muted" as const)
      : kind === "hub"
        ? ("primary" as const)
        : ("accent" as const);

const flag = (params: Params, key: string): boolean => params[key] === true;

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];

export const cashFlow: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, today, money } = view;
  const limits = periodLimits(snapshot, today);
  const held = params.period as Period | undefined;
  const asked = text(params, "p") ?? (held ? periodParam(held) : null);
  const period = clampPeriod(parsePeriod(asked, today), limits);
  const canProject = periodContains(period, today) && today < period.end;
  const projected = flag(params, "projected") && canProject;
  const compare = flag(params, "compare");
  const views = cashFlowViews(snapshot, period.start, period.end, today, { whole: money.whole });
  const mode = projected ? views.projected : views.soFar;
  const figures = new Map(mode.nodes.map((n) => [n.id, n]));
  const { headline } = mode;
  const landed = headline.ratePercent !== null || headline.incomeCents < 0;
  const loss = headline.savedCents < 0;
  const avgLabel = avgLabelOf(period.kind);
  const groupIds = mode.nodes.filter((n) => n.kind === "group").map((n) => n.id);
  const allOpen = flag(params, "all") && groupIds.length > 0;
  const opened = new Set(allOpen ? groupIds : strings(params.open));
  const shown = visibleFlow(mode.chart, opened);

  const width = typeof params.width === "number" ? params.width : DEFAULT_WIDTH;
  const cols = [...new Set(shown.nodes.map((n) => n.col))].sort((a, b) => a - b);
  const overhead = NODE + LABEL_GAP + LABEL_PAD;
  const roomFor = (n: FlowNodeView) => {
    const amount = bold(amountOf(money, n, n.valueCents));
    const word = widestWord(n.label, measure);
    return Math.max(word, amount);
  };
  const needs = cols.map(
    (col) => Math.max(0, ...shown.nodes.filter((n) => n.col === col).map(roomFor)) + overhead,
  );
  const spans = columnSpans(needs, width, width * CAP_SHARE + overhead);
  const labelRoom = (spans.at(-1) ?? 0) - NODE;
  const layout = layoutSankey(shown.nodes, shown.links, {
    width: width - labelRoom,
    height: BASE_HEIGHT,
    nodeWidth: NODE,
    gap: GAP,
    slot: SLOT,
    spans: spans.slice(0, -1),
  });
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const last = cols.at(-1);
  const roomOf = (n: PlacedNode) =>
    (n.col === last ? labelRoom : (spans[cols.indexOf(n.col)] ?? 0) - NODE) - LABEL_GAP - LABEL_PAD;
  const toneOf = (id: string) => {
    const n = figures.get(id);
    return compare && n ? nodeTone(n) : null;
  };
  const changeOf = (n: FlowNodeView) =>
    n.changeCents === null ? null : money.formatSigned(n.changeCents);
  const shownValue = (n: FlowNodeView) => (projected ? n.valueCents : n.landedCents);

  const selected = text(params, "selected");
  const picked = mode.nodes.find(
    (n) => n.id === selected && opensAs(n) === "panel" && shown.nodes.some((s) => s.id === n.id),
  );
  const lit = pathKeys(shown.nodes, shown.links, picked?.id ?? "");

  const nodes = layout.nodes.map((n) => {
    const figure = figures.get(n.id) as FlowNodeView;
    const tone = toneOf(n.id);
    const value = amountOf(money, figure, shownValue(figure));
    return {
      id: n.id,
      name: n.label,
      lines: wrapName(n.label, roomOf(n), measure, 2),
      value: figure.showValue === false ? null : value,
      change: tone ? changeOf(figure) : null,
      tone,
      color: colorOf(n.kind, tone),
      faded: n.kind === "category",
      hatch: n.projectedFill,
      opens: opensAs(figure),
      open: n.kind === "group" && opened.has(n.id),
      x: n.x,
      y: n.y,
      height: n.h,
      labelWidth: roomOf(n) + LABEL_PAD,
      spoken: `${n.label} ${value}`,
    };
  });
  const links = layout.links.map((l) => {
    const target = byId.get(l.target) as PlacedNode;
    const source = byId.get(l.source) as PlacedNode;
    const tone = toneOf(l.target);
    return {
      id: linkKey(l),
      color: colorOf(target.col >= 2 ? target.kind : source.kind, tone),
      opacity: lit.size ? (lit.has(linkKey(l)) ? 0.42 : 0.06) : tone ? 0.26 : 0.14,
      x0: l.x0,
      y0: l.y0,
      x1: l.x1,
      y1: l.y1,
      width: l.width,
    };
  });

  const listedNodes = [...shown.nodes, ...mode.nodes.filter((n) => n.kind === "spent")];
  const ordered = tableOrder(listedNodes);
  const listed = new Set(ordered.map((n) => n.id));
  const peak = Math.max(
    1,
    ...ordered.map((n) => Math.abs(shownValue(figures.get(n.id) as FlowNodeView))),
  );
  const table = ordered.map((n) => {
    const figure = figures.get(n.id) as FlowNodeView;
    const value = shownValue(figure);
    const tone = toneOf(n.id);
    return {
      id: n.id,
      name: n.kind === "netIn" ? `${n.label} net in` : n.label,
      child: n.col === 3 && listed.has(n.parent ?? ""),
      value: tableAmount(money, figure, value),
      average: figure.avgCents === null ? null : money.formatDollars(figure.avgCents),
      usual: figure.usualCents === null ? null : money.formatDollars(figure.usualCents),
      change: changeOf(figure),
      fraction: Math.abs(value) / peak,
      color: colorOf(n.kind, tone),
      opens: opensAs(figure),
      open: n.kind === "group" && opened.has(n.id),
    };
  });

  const panel = picked ? panelOf(view, period, picked, params, projected, avgLabel) : null;

  return {
    label: periodLabel(period),
    linkMonth: linkMonth(period, today),
    canProject,
    projected,
    compare,
    averageLabel: avgLabel,
    compareLabel: `Compare to ${avgLabel.toLowerCase()}`,
    lead: {
      label: landed ? mode.saved.label : "Saved",
      value: !landed
        ? "-"
        : loss
          ? money.formatDollars(mode.saved.amountCents)
          : money.formatSigned(headline.savedCents),
      tone: (!landed ? "muted" : loss ? null : "in") as Tone,
    },
    figures: [
      { label: "Income", value: money.formatBalance(headline.incomeCents) },
      { label: "Spent", value: money.formatNet(headline.spentCents) },
      {
        label: "Saving rate",
        value: headline.ratePercent === null ? "-" : `${headline.ratePercent}%`,
      },
    ],
    expected:
      !projected && mode.expectedIncomeCents > 0
        ? { label: "Expected", value: money.formatDollars(mode.expectedIncomeCents) }
        : null,
    empty: mode.nodes.length === 0 ? "No cash flow" : null,
    allOpen,
    chart: { width, height: layout.height + 12, nodeWidth: NODE, nodes, links },
    table,
    panel: panel && panel.shown,
    longer: panel?.longer ?? null,
  };
};

const SORTS = Object.keys(SORT_LABELS) as ActivitySort[];

const panelOf = (
  view: Prepared,
  period: Period,
  picked: FlowNodeView,
  params: Params,
  projected: boolean,
  avgLabel: string,
) => {
  const { snapshot, today, money } = view;
  const { categoryId } = picked;
  const sort = SORTS.find((s) => s === params.sort) ?? "newest";
  const listing = picked.kind === "income" || !!categoryId;
  const listed = longerRows(view, params, listing && lacksRowsSince(snapshot, period.start));
  const from = listed.view.snapshot;
  const rows: Transaction[] =
    listed.loading || listed.failed
      ? []
      : picked.kind === "income"
        ? incomeActivity(from, picked.id, period.start, period.end)
        : categoryId
          ? categoryActivity(from, categoryId, period.start, period.end)
          : [];
  const upcoming =
    projected && picked.kind === "category" && categoryId
      ? upcomingCategoryBills(snapshot, categoryId, today, period.end)
      : [];
  const row = listRows(listed.view, new Set());
  const category = snapshot.categories.find((c) => c.id === categoryId);
  const shown = {
    id: picked.id,
    name: picked.label,
    categoryId: category?.id ?? null,
    period: `${periodLabel(period)}${projected ? ", projected" : ""}`,
    figures: [
      {
        label: picked.kind === "income" ? "Received" : "Net",
        value:
          picked.kind === "income"
            ? money.formatBalance(picked.panelCents)
            : money.formatNet(picked.panelCents),
      },
      {
        label: avgLabel,
        value: picked.avgCents === null ? "-" : money.formatDollars(picked.avgCents),
      },
      ...(picked.usualCents === null
        ? []
        : [{ label: "Avg by today", value: money.formatDollars(picked.usualCents) }]),
    ],
    loading: listed.loading,
    failed: listed.failed ? "Could not load the transactions" : null,
    count: rows.length,
    sorts: SORTS.map((key) => ({ key, label: SORT_LABELS[key], selected: key === sort })),
    rows: activityOrder(rows, sort).map((t) => ({
      ...row(t, { shown: new Map(), partial: new Set() }),
      opens: parentId(t.id),
      net: null,
      amount: {
        text: money.formatSigned(money.rowShown(t.amountCents)),
        tone: inTone(t.amountCents > 0),
      },
    })),
    upcoming: upcoming.map((b) => ({
      id: b.id,
      name: b.merchant,
      date: shortDate(b.date),
      amount: money.formatCents(Math.abs(b.amountCents)),
    })),
  };
  return { shown, longer: listed.wanted };
};

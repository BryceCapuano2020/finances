import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import { type CashFlow, cashFlow, type FlowKind, type FlowLink } from "../flows/cash-flow.ts";
import { withoutSingleHub } from "../flows/hub.ts";
import {
  differenceCents,
  ratePercent,
  shownCents,
  sumCents,
  totalShownCents,
  type ViewOptions,
} from "./rounding.ts";

const TRAILING_DAYS = 90;
const DAYS_PER_MONTH = 30;
const MIN_INCOME_SHARE = 0.1;

export interface FlowHeadline {
  incomeCents: number;
  spentCents: number;
  savedCents: number;
  ratePercent: number | null;
}

export interface FlowNodeView {
  id: string;
  label: string;
  col: 0 | 1 | 2 | 3;
  kind: FlowKind;
  parent?: string;
  categoryId?: string;
  valueCents: number;
  projectedCents: number;
  landedCents: number;
  usualCents: number | null;
  avgCents: number | null;
  panelCents: number;
  panelUsualCents: number | null;
  compareCents: number | null;
  changeCents: number | null;
  showValue: boolean;
}

export interface FlowLinkView extends FlowLink {
  shownCents: number;
  sharePercent: number | null;
}

export interface FlowChartView {
  nodes: FlowNodeView[];
  links: FlowLinkView[];
}

export interface CashFlowModeView {
  headline: FlowHeadline;
  expectedIncomeCents: number;
  nodes: FlowNodeView[];
  links: FlowLink[];
  chart: FlowChartView;
}

export interface CashFlowViews {
  soFar: CashFlowModeView;
  projected: CashFlowModeView;
}

export type CashFlowViewOptions = ViewOptions;

const sumKind = (flow: CashFlow, kind: FlowKind): number =>
  sumCents(flow.nodes.filter((n) => n.kind === kind).map((n) => n.valueCents));

const spendsOf = (kind: FlowKind) => kind === "category" || kind === "netIn" || kind === "group";

const modeView = (
  flow: CashFlow,
  projected: boolean,
  incomeFloorCents: number,
  whole: boolean,
  landedFlow: CashFlow = flow,
): CashFlowModeView => {
  const landedValue = new Map(landedFlow.nodes.map((n) => [n.id, n.valueCents]));
  const income = sumCents(
    flow.nodes
      .filter((n) => n.kind === "income")
      .map((n) => n.valueCents - (projected ? 0 : n.projectedCents)),
  );
  const spent = sumKind(flow, "group") - sumKind(flow, "netIn");
  const saved = income - spent;
  const compareOf = (n: CashFlow["nodes"][number]) => (projected ? n.avgCents : n.usualCents);
  const anyHistory = flow.nodes.some((n) => spendsOf(n.kind) && compareOf(n) !== null);
  const nodes = flow.nodes.map((n): FlowNodeView => {
    const compare = compareOf(n);
    const spendValue = n.kind === "netIn" ? -n.valueCents : n.valueCents;
    const usual = n.usualCents === null ? null : shownCents(n.usualCents, whole);
    const avg = n.avgCents === null ? null : shownCents(n.avgCents, whole);
    const change =
      spendsOf(n.kind) && anyHistory ? differenceCents(spendValue, compare ?? 0, whole) : null;
    return {
      ...n,
      valueCents: shownCents(n.valueCents, whole),
      projectedCents: shownCents(n.projectedCents, whole),
      landedCents:
        n.kind === "saved"
          ? shownCents(saved, whole)
          : shownCents(landedValue.get(n.id) ?? 0, whole),
      usualCents: usual,
      avgCents: avg,
      panelCents: shownCents(spendValue, whole),
      panelUsualCents: usual === avg ? null : usual,
      compareCents: compare === null ? null : shownCents(compare, whole),
      changeCents: change === null ? null : n.kind === "netIn" ? -change : change,
      showValue: n.kind !== "hub",
    };
  });
  const chartOf = (pick: typeof withoutSingleHub): FlowChartView => {
    const view = pick({ nodes: flow.nodes, links: flow.links });
    const ids = new Set(view.nodes.map((n) => n.id));
    const landedLinks = new Map(
      pick({ nodes: landedFlow.nodes, links: landedFlow.links }).links.map((l) => [
        `${l.source}>${l.target}`,
        l.valueCents,
      ]),
    );
    return {
      nodes: nodes.filter((n) => ids.has(n.id)),
      links: view.links.map((l) => {
        const landed = projected ? l.valueCents : (landedLinks.get(`${l.source}>${l.target}`) ?? 0);
        return {
          ...l,
          shownCents: shownCents(landed, whole),
          sharePercent: income > 0 ? ratePercent(landed, income) : null,
        };
      }),
    };
  };
  return {
    expectedIncomeCents: shownCents(
      sumCents(flow.nodes.filter((n) => n.kind === "income").map((n) => n.projectedCents)),
      whole,
    ),
    chart: chartOf(withoutSingleHub),
    headline: {
      incomeCents: shownCents(income, whole),
      spentCents: shownCents(spent, whole),
      savedCents: shownCents(saved, whole),
      ratePercent: income > 0 && income >= incomeFloorCents ? ratePercent(saved, income) : null,
    },
    nodes,
    links: flow.links,
  };
};

export const landedHeadline = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  whole = true,
): FlowHeadline =>
  modeView(cashFlow(snapshot, from, to, { today, upcomingIncome: false }), false, 0, whole)
    .headline;

export const cashFlowViews = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  { whole = true }: CashFlowViewOptions = {},
): CashFlowViews => {
  const landed = cashFlow(snapshot, from, to, { today, upcomingIncome: false });
  const covered = !landed.nodes.some((n) => n.kind === "fromSavings");
  const drawn = covered ? cashFlow(snapshot, from, to, { today }) : landed;
  const ahead = cashFlow(snapshot, from, to, { today, projected: true });
  const trailing = cashFlow(snapshot, addDays(to, 1 - TRAILING_DAYS), to);
  const floor = (trailing.incomeCents / (TRAILING_DAYS / DAYS_PER_MONTH)) * MIN_INCOME_SHARE;
  const landedIncome = sumKind(landed, "income");
  const gate = landedIncome >= floor ? 0 : Number.POSITIVE_INFINITY;
  return {
    soFar: modeView(drawn, false, gate, whole, landed),
    projected: modeView(ahead, true, gate, whole),
  };
};

export const flowTotalCents = (cents: number[], whole = true): number =>
  totalShownCents(cents, whole);

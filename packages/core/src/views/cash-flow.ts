import { addDays } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import {
  type CashFlow,
  cashFlow,
  type FlowKind,
  type FlowLink,
  type FlowNode,
} from "../flows/cash-flow.ts";
import { withoutSingleHub } from "../flows/hub.ts";
import {
  apportionShown,
  ratePercent,
  shownCents,
  sumCents,
  totalShownCents,
  type ViewOptions,
} from "./rounding.ts";

const TRAILING_DAYS = 90;
const DAYS_PER_MONTH = 30;
const MIN_INCOME_SHARE = 0.1;
const PERCENT = 100;

export interface FlowHeadline {
  incomeCents: number;
  spentCents: number;
  savedCents: number;
  ratePercent: number | null;
}

/** The headline's savedCents as shown: a loss is named for where the money came from, unsigned. */
export interface SavedShown {
  label: "Saved" | "From savings";
  amountCents: number;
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
  hasUsual: boolean;
  panelCents: number;
  compareCents: number | null;
  changeCents: number | null;
  sharePercent: number | null;
  projectedFill: number;
  showValue: boolean;
}

export interface FlowChartNode extends FlowNodeView {
  share: number;
}

export interface FlowLinkView extends FlowLink {
  shownCents: number;
  sharePercent: number | null;
  share: number;
}

export interface FlowChartView {
  nodes: FlowChartNode[];
  links: FlowLinkView[];
}

export interface CashFlowModeView {
  headline: FlowHeadline;
  saved: SavedShown;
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

export const incomeSharePercent = (cents: number, incomeCents: number): number | null => {
  if (incomeCents <= 0) return null;
  const percent = (cents / incomeCents) * PERCENT;
  return percent < 0 ? -Math.round(-percent) : Math.round(percent);
};

const chartWhole = (nodes: FlowNodeView[]): number =>
  Math.max(
    ...[0, 1, 2].map((col) =>
      sumCents(nodes.filter((n) => n.col === col).map((n) => Math.max(0, n.valueCents))),
    ),
  );

const shareOf = (cents: number, whole: number): number =>
  whole > 0 ? Math.max(0, cents) / whole : 0;

const spendsOf = (kind: FlowKind) => kind === "category" || kind === "netIn" || kind === "group";

const DOLLAR = 100;

/** Rounded spending plus rounded saving, kept within what the income rows can round to. */
const incomeTotal = (income: FlowNode[], spentCents: number, whole: boolean): number => {
  const cents = income.map((n) => n.valueCents);
  const wanted = shownCents(spentCents, whole) + shownCents(sumCents(cents) - spentCents, whole);
  const bound = (round: (n: number) => number) =>
    sumCents(cents.map((c) => round(c / DOLLAR) * DOLLAR));
  return Math.max(bound(Math.floor), Math.min(bound(Math.ceil), wanted));
};

const shownOf = (flow: CashFlow, shown: Map<string, number>, kinds: FlowKind[]): number =>
  sumCents(flow.nodes.filter((n) => kinds.includes(n.kind)).map((n) => shown.get(n.id) ?? 0));

const shownIncome = (flow: CashFlow, shown: Map<string, number>): number =>
  shownOf(flow, shown, ["income"]);

const shownSpent = (flow: CashFlow, shown: Map<string, number>): number =>
  shownOf(flow, shown, ["group"]) - shownOf(flow, shown, ["netIn"]);

const savedShown = (savedCents: number): SavedShown => ({
  label: savedCents < 0 ? "From savings" : "Saved",
  amountCents: Math.abs(savedCents),
});

/**
 * The shown figures of the ribbons out of From savings, which add up to its row. A ribbon that is
 * all of a group shows the group's figure, and a ribbon shared with income takes the rest.
 */
const savingsRibbons = (
  ribbons: { cents: number; groupShownCents: number | undefined }[],
  whole: boolean,
  rowCents: number | undefined,
): number[] => {
  const shared = ribbons.filter((r) => r.groupShownCents === undefined);
  const fixed = sumCents(ribbons.map((r) => r.groupShownCents ?? 0));
  const rest = rowCents === undefined ? -1 : rowCents - fixed;
  // With no shared ribbon to take a spare dollar, the row still wins.
  if (shared.length === 0 || rest < 0) {
    return apportionShown(
      ribbons.map((r) => r.groupShownCents ?? r.cents),
      whole,
      rowCents,
    );
  }
  const split = apportionShown(
    shared.map((r) => r.cents),
    whole,
    rest,
  );
  return ribbons.map((r) => r.groupShownCents ?? split.shift() ?? 0);
};

/**
 * The shown figure of every row in one flow. The spending rows (groups and net-in) add up to the
 * rounded spending, the figure Budget and Breakdown show. The income rows add up to that plus the
 * rounded saving, as near as their own rounding allows, so Income minus Spent is Saved. Each group's
 * categories add up to the group. Income and net-in rows are money in, so they come out positive.
 * Groups and categories are spending. From savings is what Spent has over Income.
 */
const shownFigures = (flow: CashFlow, whole: boolean): Map<string, number> => {
  const asSpend = (n: FlowNode, cents: number) => (n.kind === "netIn" ? -cents : cents);
  const shown = new Map<string, number>();
  const put = (rows: FlowNode[], total?: number) => {
    const dollars = apportionShown(
      rows.map((n) => asSpend(n, n.valueCents)),
      whole,
      total,
    );
    for (const [i, n] of rows.entries()) shown.set(n.id, asSpend(n, dollars[i] ?? 0));
  };
  const spending = flow.nodes.filter((n) => n.kind === "group" || n.kind === "netIn");
  const income = flow.nodes.filter((n) => n.kind === "income");
  const spentExact = sumCents(spending.map((n) => asSpend(n, n.valueCents)));
  put(spending);
  put(income, incomeTotal(income, spentExact, whole));
  for (const group of flow.nodes.filter((n) => n.kind === "group")) {
    const members = flow.nodes.filter((n) => n.parent === group.id);
    const split = apportionShown(
      members.map((n) => n.valueCents),
      whole,
      shown.get(group.id),
    );
    for (const [i, n] of members.entries()) shown.set(n.id, split[i] ?? 0);
  }
  if (flow.nodes.some((n) => n.kind === "fromSavings")) {
    shown.set("fromSavings", shownSpent(flow, shown) - shownIncome(flow, shown));
  }
  return shown;
};

const modeView = (
  flow: CashFlow,
  projected: boolean,
  incomeFloorCents: number,
  whole: boolean,
  landedFlow: CashFlow = flow,
  inHandFlow: CashFlow = landedFlow,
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
  const spendValueOf = (n: CashFlow["nodes"][number], cents: number) =>
    n.kind === "netIn" ? -cents : cents;
  const rowNodes = flow.nodes.filter((n) => n.kind === "group" || n.kind === "netIn");
  const apportioned = (pick: (n: CashFlow["nodes"][number]) => number) => {
    const dollars = apportionShown(
      rowNodes.map((n) => spendValueOf(n, pick(n))),
      whole,
    );
    return new Map(rowNodes.map((n, i) => [n.id, spendValueOf(n, dollars[i] ?? 0)]));
  };
  const valueRows = shownFigures(flow, whole);
  const landedRows = projected ? valueRows : shownFigures(landedFlow, whole);
  const landedSpent = shownSpent(landedFlow, landedRows);
  const landedIncome = shownIncome(landedFlow, landedRows);
  const inHandRows = shownFigures(inHandFlow, whole);
  const savedInHand = shownIncome(inHandFlow, inHandRows) - shownSpent(inHandFlow, inHandRows);
  const belowZero = sumCents(
    landedFlow.nodes
      .filter((n) => n.kind === "income" && n.valueCents < 0)
      .map((n) => landedRows.get(n.id) ?? 0),
  );
  const fromSavings = landedRows.get("fromSavings");
  const nodes = flow.nodes.map((n): FlowNodeView => {
    const compare = compareOf(n);
    const usual = n.usualCents === null ? null : shownCents(n.usualCents, whole);
    const avg = n.avgCents === null ? null : shownCents(n.avgCents, whole);
    const value = valueRows.get(n.id) ?? shownCents(n.valueCents, whole);
    const expected = shownCents(n.projectedCents, whole);
    // Saved is hatched for whatever landed money does not cover, as income is.
    const due = n.kind === "saved" ? value - Math.max(0, savedInHand) : expected;
    const landed =
      n.kind === "saved"
        ? landedIncome - landedSpent
        : (landedRows.get(n.id) ?? shownCents(landedValue.get(n.id) ?? 0, whole));
    // Up and Down is the difference of the two figures the row shows.
    const shownCompare = compare === null ? null : shownCents(compare, whole);
    const figure = projected ? value : landed;
    const change =
      spendsOf(n.kind) && anyHistory ? spendValueOf(n, figure) - (shownCompare ?? 0) : null;
    return {
      ...n,
      valueCents: value,
      projectedCents: expected,
      landedCents: landed,
      usualCents: usual === avg ? null : usual,
      hasUsual: usual !== null,
      avgCents: avg,
      panelCents: spendValueOf(n, figure),
      compareCents: shownCompare,
      changeCents: change === null ? null : n.kind === "netIn" ? -change : change,
      sharePercent:
        n.kind === "income" && figure < 0
          ? null
          : incomeSharePercent(Math.abs(figure), landedIncome),
      projectedFill: Math.max(0, Math.min(1, due / Math.max(1, value))),
      showValue: n.kind !== "hub",
    };
  });
  const spentRow = (): FlowNodeView => {
    const sum = (rows: Map<string, number>) =>
      sumCents(rowNodes.map((n) => spendValueOf(n, rows.get(n.id) ?? 0)));
    const value = sum(valueRows);
    const landed = sum(landedRows);
    return {
      id: "sum:spent",
      label: "Spent",
      col: 2,
      kind: "spent",
      valueCents: value,
      projectedCents: sum(apportioned((n) => n.projectedCents)),
      landedCents: landed,
      usualCents: null,
      hasUsual: false,
      avgCents: null,
      panelCents: value,
      compareCents: null,
      changeCents: null,
      sharePercent: incomeSharePercent(Math.abs(projected ? value : landed), landedIncome),
      projectedFill: 0,
      showValue: true,
    };
  };
  const chartOf = (pick: typeof withoutSingleHub): FlowChartView => {
    const view = pick({ nodes: flow.nodes, links: flow.links });
    const ids = new Set(view.nodes.map((n) => n.id));
    const drawn = nodes.filter((n) => ids.has(n.id));
    const chartCents = chartWhole(drawn);
    const landedLinks = new Map(
      pick({ nodes: landedFlow.nodes, links: landedFlow.links }).links.map((l) => [
        `${l.source}>${l.target}`,
        l.valueCents,
      ]),
    );
    const landedOf = (l: FlowLink) =>
      projected ? l.valueCents : (landedLinks.get(`${l.source}>${l.target}`) ?? 0);
    const drawnFromSavings = view.links.filter((l) => l.source === "fromSavings");
    const split = savingsRibbons(
      drawnFromSavings.map((l) => ({
        cents: landedOf(l),
        groupShownCents:
          landedOf(l) === landedValue.get(l.target) ? landedRows.get(l.target) : undefined,
      })),
      whole,
      fromSavings === undefined ? undefined : Math.max(0, fromSavings + belowZero),
    );
    const savingsShown = new Map(drawnFromSavings.map((l, i) => [l, split[i]]));
    return {
      nodes: drawn.map((n) => ({ ...n, share: shareOf(n.valueCents, chartCents) })),
      links: view.links.map((l) => {
        const landed = landedOf(l);
        return {
          ...l,
          shownCents: savingsShown.get(l) ?? shownCents(landed, whole),
          sharePercent: income > 0 ? ratePercent(landed, income) : null,
          share: shareOf(l.valueCents, chartCents),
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
    saved: savedShown(landedIncome - landedSpent),
    headline: {
      incomeCents: landedIncome,
      spentCents: landedSpent,
      savedCents: landedIncome - landedSpent,
      ratePercent: income > 0 && income >= incomeFloorCents ? ratePercent(saved, income) : null,
    },
    nodes: rowNodes.length > 0 ? [...nodes, spentRow()] : nodes,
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
    projected: modeView(ahead, true, gate, whole, ahead, landed),
  };
};

export const flowTotalCents = (cents: number[], whole = true): number =>
  totalShownCents(cents, whole);

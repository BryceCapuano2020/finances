import type { CashFlow, IsoDate, Snapshot } from "@finances/core";
import { addDays, cashFlow } from "@finances/core";

export type { CashFlow, FlowLink, FlowNode } from "@finances/core";

const MIN_INCOME_SHARE = 0.1;
const DAYS_PER_MONTH = 30;
const TRAILING_DAYS = 90;

const clampRate = (rate: number): number => Math.max(-1, Math.min(1, rate));

export const displayedSavingsRate = (
  month: Pick<CashFlow, "incomeCents" | "savingsRate">,
  trailing: Pick<CashFlow, "incomeCents">,
  trailingDays: number,
): number | null => {
  const monthlyAverage = trailing.incomeCents / (trailingDays / DAYS_PER_MONTH);
  return month.incomeCents < monthlyAverage * MIN_INCOME_SHARE
    ? null
    : clampRate(month.savingsRate);
};

const withoutDeficit = (flow: CashFlow): CashFlow => ({
  ...flow,
  nodes: flow.nodes
    .filter((n) => n.id !== "deficit")
    .map((n) => (n.id === "hub" ? { ...n, label: "Spending" } : n)),
  links: flow.links.filter((l) => l.source !== "deficit"),
});

export interface CashFlowView {
  flow: CashFlow;
  incomeLanded: boolean;
  savingsRate: number | null;
}

export const cashFlowView = (snapshot: Snapshot, from: IsoDate, to: IsoDate): CashFlowView => {
  const flow = cashFlow(snapshot, from, to);
  const trailing = cashFlow(snapshot, addDays(to, 1 - TRAILING_DAYS), to);
  const savingsRate = displayedSavingsRate(flow, trailing, TRAILING_DAYS);
  return savingsRate === null
    ? { flow: withoutDeficit(flow), incomeLanded: false, savingsRate }
    : { flow, incomeLanded: true, savingsRate };
};

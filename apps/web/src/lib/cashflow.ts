import type { CashFlow, IsoDate } from "@finances/core";
import { addDays, cashFlow } from "@finances/core";
import { coreSnapshot, type Snapshot } from "./merchant.ts";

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

export interface CashFlowView {
  flow: CashFlow;
  incomeLanded: boolean;
  savingsRate: number | null;
}

export interface FlowChoices {
  projected: boolean;
  plan: Record<string, number>;
}

export const cashFlowView = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
  { projected, plan }: FlowChoices = { projected: false, plan: {} },
): CashFlowView => {
  const flow = cashFlow(coreSnapshot(snapshot), from, to, { today, projected, plan });
  const trailing = cashFlow(coreSnapshot(snapshot), addDays(to, 1 - TRAILING_DAYS), to);
  const landed = projected ? cashFlow(coreSnapshot(snapshot), from, to, { today }) : flow;
  const incomeLanded = displayedSavingsRate(landed, trailing, TRAILING_DAYS) !== null;
  const savingsRate = incomeLanded ? displayedSavingsRate(flow, trailing, TRAILING_DAYS) : null;
  return { flow, incomeLanded, savingsRate };
};

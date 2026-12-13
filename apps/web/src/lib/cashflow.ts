import type { CashFlow, IsoDate } from "@finances/core";
import { addDays, cashFlow, liveStreams } from "@finances/core";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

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

export interface FlowTotals {
  incomeCents: number;
  spentCents: number;
}

export const flowTotals = (flow: CashFlow): FlowTotals => ({
  incomeCents: flow.nodes
    .filter((n) => n.kind === "income" || n.kind === "netIn")
    .reduce((sum, n) => sum + n.valueCents, 0),
  spentCents: flow.nodes
    .filter((n) => n.kind === "group")
    .reduce((sum, n) => sum + n.valueCents, 0),
});

export interface CashFlowView {
  flow: CashFlow;
  totals: FlowTotals;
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
  const totals = flowTotals(flow);
  const incomeLanded =
    totals.incomeCents > 0 && displayedSavingsRate(landed, trailing, TRAILING_DAYS) !== null;
  const rate =
    totals.incomeCents > 0 ? (totals.incomeCents - totals.spentCents) / totals.incomeCents : 0;
  const savingsRate = incomeLanded
    ? displayedSavingsRate(
        { incomeCents: totals.incomeCents, savingsRate: rate },
        trailing,
        TRAILING_DAYS,
      )
    : null;
  return { flow, totals, incomeLanded, savingsRate };
};

export interface UpcomingBill {
  id: string;
  merchant: string;
  date: IsoDate;
  amountCents: number;
}

export const upcomingBills = (
  snapshot: Pick<Snapshot, "recurring">,
  categoryId: string,
  today: IsoDate,
  to: IsoDate,
): UpcomingBill[] =>
  liveStreams(snapshot.recurring, today)
    .filter((s) => s.categoryId === categoryId && s.amountCents < 0)
    .flatMap((s) =>
      s.nextDate && s.nextDate > today && s.nextDate <= to
        ? [{ id: s.id, merchant: s.merchant, date: s.nextDate, amountCents: s.amountCents }]
        : [],
    );

export const incomeActivity = (
  snapshot: Pick<Snapshot, "transactions" | "categories">,
  nodeId: string,
  from: IsoDate,
  to: IsoDate,
): Transaction[] => {
  const id = nodeId.replace(/^inc:/, "");
  const known = new Set(snapshot.categories.map((c) => c.id));
  return snapshot.transactions.filter(
    (t) =>
      !t.pending &&
      t.date >= from &&
      t.date <= to &&
      t.amountCents > 0 &&
      (known.has(t.categoryId ?? "") ? t.categoryId === id : id === "Uncategorized"),
  );
};

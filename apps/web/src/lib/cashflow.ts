import type { CashFlowModeView, FlowNodeView, upcomingCategoryBills } from "@finances/core";

export type { FlowLink, FlowNode } from "@finances/core";

export interface FlowShown {
  byId: Map<string, FlowNodeView>;
  incomeCents: number;
}

export const flowShown = (mode: CashFlowModeView): FlowShown => ({
  byId: new Map(mode.nodes.map((n) => [n.id, n])),
  incomeCents: mode.headline.incomeCents,
});

export type UpcomingBill = ReturnType<typeof upcomingCategoryBills>[number];

export { incomeActivity } from "@finances/views/cash-flow-income";

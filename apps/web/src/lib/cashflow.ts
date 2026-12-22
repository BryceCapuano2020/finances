import type {
  CashFlowModeView,
  FlowNodeView,
  IsoDate,
  upcomingCategoryBills,
} from "@finances/core";
import type { Snapshot, Transaction } from "./merchant.ts";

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

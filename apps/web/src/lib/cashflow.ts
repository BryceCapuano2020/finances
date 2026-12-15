import type { CashFlowModeView, FlowNodeView, IsoDate } from "@finances/core";
import { liveStreams } from "@finances/core";
import type { Snapshot, Transaction } from "./merchant.ts";

export type { CashFlow, FlowLink, FlowNode } from "@finances/core";

export interface FlowShown {
  byId: Map<string, FlowNodeView>;
  incomeCents: number;
}

export const flowShown = (mode: CashFlowModeView): FlowShown => ({
  byId: new Map(mode.nodes.map((n) => [n.id, n])),
  incomeCents: mode.headline.incomeCents,
});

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

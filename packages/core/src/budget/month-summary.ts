import { monthEnd } from "../dates.ts";
import type { IsoMonth, Snapshot } from "../domain.ts";
import { cashFlow } from "../flows/index.ts";

export interface MonthSummary {
  incomeCents: number;
  expenseCents: number;
  savedCents: number;
  savingsRate: number;
}

export const monthSummary = (snapshot: Snapshot, month: IsoMonth): MonthSummary => {
  const flow = cashFlow(snapshot, `${month}-01`, monthEnd(month));
  return {
    incomeCents: flow.incomeCents,
    expenseCents: flow.expenseCents,
    savedCents: flow.netCents,
    savingsRate: flow.savingsRate,
  };
};

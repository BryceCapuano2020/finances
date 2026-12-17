import { billStreams } from "../budget/bill-schedule.ts";
import { billRows } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { shownCents, type ViewOptions } from "./rounding.ts";

export type BillState = "paid" | "late" | "upcoming";

export interface BillPayment {
  id: string;
  date: IsoDate;
  shownCents: number;
}

export interface BillView {
  categoryId: string;
  name: string;
  payee: string;
  dueDate: IsoDate;
  status: BillState;
  shownCents: number;
  editPlanCents: number;
  payments: BillPayment[];
  streamIds: string[];
}

const RECENT = 6;
const INFERRED = "inferred-";

export const billView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  categoryId: string,
  { whole = true }: ViewOptions = {},
): BillView | null => {
  const row = billRows(snapshot, month, today).find((r) => r.categoryId === categoryId);
  if (!row) return null;
  const streams = billStreams(snapshot, today).filter((s) => s.categoryId === categoryId);
  const payments = snapshot.transactions
    .filter((t) => t.categoryId === categoryId && t.amountCents < 0 && !t.pending)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT)
    .map((t) => ({ id: t.id, date: t.date, shownCents: shownCents(-t.amountCents, whole) }));
  return {
    categoryId,
    name: row.name,
    payee: streams[0]?.merchant ?? row.name,
    dueDate: row.dueDate,
    status: row.paidCents !== null ? "paid" : row.dueDate < today ? "late" : "upcoming",
    shownCents: shownCents(row.paidCents ?? row.planCents, whole),
    editPlanCents: row.lineCents,
    payments,
    streamIds: streams.filter((s) => !s.id.startsWith(INFERRED)).map((s) => s.id),
  };
};

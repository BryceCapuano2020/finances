import { billStreams } from "../budget/bill-schedule.ts";
import { billRows, markedBillRows } from "../budget/bills.ts";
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
  marked: boolean;
  payments: BillPayment[];
  streamIds: string[];
}

const RECENT = 6;

export const billView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  id: string,
  { whole = true }: ViewOptions = {},
): BillView | null => {
  const row = [...billRows(snapshot, month, today), ...markedBillRows(snapshot, month, today)].find(
    (r) => r.id === id,
  );
  if (!row) return null;
  const merchant = row.name.toLowerCase();
  const streams = billStreams(snapshot, today).filter((s) =>
    row.marked ? s.id === row.id : s.categoryId === row.categoryId,
  );
  const payments = snapshot.transactions
    .filter(
      (t) =>
        t.amountCents < 0 &&
        !t.pending &&
        (row.marked ? t.merchant.toLowerCase() === merchant : t.categoryId === row.categoryId),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT)
    .map((t) => ({ id: t.id, date: t.date, shownCents: shownCents(-t.amountCents, whole) }));
  return {
    categoryId: row.categoryId,
    name: row.name,
    payee: streams[0]?.merchant ?? row.name,
    dueDate: row.dueDate,
    status: row.paidCents !== null ? "paid" : row.dueDate < today ? "late" : "upcoming",
    shownCents: shownCents(row.paidCents ?? row.planCents, whole),
    editPlanCents: row.lineCents,
    marked: row.marked === true,
    payments,
    streamIds: streams.map((s) => s.id),
  };
};

import {
  type BillState,
  billRows,
  billState,
  billTotalCents,
  isCleared,
  markedBillRows,
} from "../budget/bills.ts";
import { duesIn, scheduleOf } from "../budget/dues.ts";
import { addDays } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { shownCents, type ViewOptions } from "./rounding.ts";

export type { BillState };

export interface BillPayment {
  id: string;
  entryId: string;
  date: IsoDate;
  shownCents: number;
}

export interface BillView {
  categoryId: string;
  name: string;
  payee: string;
  dueDate: IsoDate;
  status: BillState;
  cleared: boolean;
  shownCents: number;
  editPlanCents: number;
  marked: boolean;
  payments: BillPayment[];
  streamIds: string[];
}

export const BILL_PAYMENTS = 6;
const DUE_SPAN_DAYS = 400;

export const billView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  id: string,
  { whole = true }: ViewOptions = {},
): BillView | null => {
  const row = [...billRows(snapshot, month, today), ...markedBillRows(snapshot, month, today)].find(
    (r) => r.id === id || r.entries.some((e) => e.id === id),
  );
  if (!row) return null;
  const ids = new Set(row.entries.map((e) => e.id));
  const oldest = snapshot.transactions.reduce(
    (first, t) => (t.date < first ? t.date : first),
    today,
  );
  const settled = new Map(
    duesIn(snapshot, addDays(oldest, -DUE_SPAN_DAYS), addDays(today, DUE_SPAN_DAYS), today)
      .filter((d) => ids.has(d.entryId))
      .flatMap((d) => d.payments.map((p) => [p.transactionId, d.entryId] as const)),
  );
  const payments = snapshot.transactions
    .filter((t) => settled.has(t.id))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, BILL_PAYMENTS)
    .map((t) => ({
      id: t.id,
      entryId: settled.get(t.id) ?? "",
      date: t.date,
      shownCents: shownCents(-t.amountCents, whole),
    }));
  return {
    categoryId: row.categoryId,
    name: row.name,
    payee: scheduleOf(snapshot).find((e) => ids.has(e.id))?.payees[0] ?? row.name,
    dueDate: row.dueDate,
    status: billState(row),
    cleared: isCleared(row),
    shownCents: shownCents(isCleared(row) ? billTotalCents(row) : row.planCents, whole),
    editPlanCents: row.lineCents,
    marked: row.marked === true,
    payments,
    streamIds: [...ids],
  };
};

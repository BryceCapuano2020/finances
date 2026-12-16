import { billCardRows } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { shownCents, totalShownCents, type ViewOptions } from "./rounding.ts";

export interface BillRowView {
  categoryId: string;
  name: string;
  dueDate: IsoDate;
  paid: boolean;
  planCents: number;
  paidCents: number | null;
  shownCents: number;
  editPlanCents: number;
}

export interface BillsView {
  rows: BillRowView[];
  paidCents: number;
  leftCents: number;
  totalCents: number;
}

export const billsView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): BillsView => {
  const rows = billCardRows(snapshot, month, today);
  const paid = rows.filter((r) => r.paidCents !== null);
  return {
    rows: rows.map((r) => ({
      categoryId: r.categoryId,
      name: r.name,
      dueDate: r.dueDate,
      paid: r.paidCents !== null,
      planCents: shownCents(r.planCents, whole),
      paidCents: r.paidCents === null ? null : shownCents(r.paidCents, whole),
      shownCents: shownCents(r.paidCents ?? r.planCents, whole),
      editPlanCents: r.lineCents,
    })),
    paidCents: totalShownCents(
      paid.map((r) => r.paidCents ?? 0),
      whole,
    ),
    leftCents: totalShownCents(
      rows.filter((r) => r.paidCents === null).map((r) => r.planCents),
      whole,
    ),
    totalCents: totalShownCents(
      rows.map((r) => r.paidCents ?? r.planCents),
      whole,
    ),
  };
};

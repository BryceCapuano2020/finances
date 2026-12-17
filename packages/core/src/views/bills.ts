import { billCardRows } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { planView } from "./plan.ts";
import { shownCents, totalShownCents, type ViewOptions } from "./rounding.ts";

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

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
  const dated = new Set(rows.map((r) => r.categoryId));
  // Planned fixed categories with no due date still count, as on the Bills card header.
  const undatedLeft = sum(
    (
      planView(snapshot, month, { whole, today }).sections.find((s) => s.key === "fixed")?.rows ??
      []
    )
      .filter((r) => !dated.has(r.id))
      .map((r) => r.leftCents),
  );
  const left = totalShownCents(
    rows.filter((r) => r.paidCents === null).map((r) => r.planCents),
    whole,
  );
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
    leftCents: left + undatedLeft,
    totalCents:
      totalShownCents(
        rows.map((r) => r.paidCents ?? r.planCents),
        whole,
      ) + undatedLeft,
  };
};

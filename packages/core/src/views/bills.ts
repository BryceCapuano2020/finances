import { type BillState, billCardRows, billState } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { planView } from "./plan.ts";
import { shownCents, totalShownCents, type ViewOptions } from "./rounding.ts";

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export interface BillRowView {
  id: string;
  categoryId: string;
  marked: boolean;
  name: string;
  dueDate: IsoDate;
  paid: boolean;
  status: BillState;
  planCents: number;
  paidCents: number | null;
  shownCents: number;
  editPlanCents: number;
}

export interface BillsView {
  rows: BillRowView[];
  markedPaidCents: number;
  markedCents: number;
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
  const marked = rows.filter((r) => r.marked);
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
    markedPaidCents: totalShownCents(
      marked.map((r) => r.paidCents ?? 0),
      whole,
    ),
    markedCents: totalShownCents(
      marked.map((r) => r.paidCents ?? r.planCents),
      whole,
    ),
    rows: rows.map((r) => ({
      id: r.id,
      categoryId: r.categoryId,
      marked: r.marked === true,
      name: r.name,
      dueDate: r.dueDate,
      paid: r.paidCents !== null,
      status: billState(r, today),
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

interface FixedFigures {
  spentCents: number;
  plannedCents: number;
  rows?: Array<{ spentCents: number; planCents: number }>;
}

export const billsCardFigures = (
  fixed: FixedFigures | undefined,
  view: BillsView,
): { paidCents: number; totalCents: number } => {
  // Paid is actual charges, counted per category up to its plan, so paid is always part of total
  // and the left figure still equals the unpaid rows.
  const rows = fixed?.rows ?? [
    { spentCents: fixed?.spentCents ?? 0, planCents: fixed?.plannedCents ?? 0 },
  ];
  return {
    paidCents: sum(rows.map((r) => Math.min(r.spentCents, r.planCents))) + view.markedPaidCents,
    totalCents: (fixed?.plannedCents ?? 0) + view.markedCents,
  };
};

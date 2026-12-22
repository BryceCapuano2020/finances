import { type BillState, billCardRows, billState } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { planView } from "./plan.ts";
import { apportionShown, shownCents, type ViewOptions } from "./rounding.ts";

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
  // One apportioning pass over what each bill counts for, paid or planned, so every total below
  // is the sum of the rows shown.
  const counted = apportionShown(
    rows.map((r) => r.paidCents ?? r.planCents),
    whole,
  );
  const shownOf = (r: (typeof rows)[number]) => counted[rows.indexOf(r)] ?? 0;
  const paidOf = (list: typeof rows) =>
    sum(list.filter((r) => r.paidCents !== null).map((r) => shownOf(r)));
  const left = sum(rows.filter((r) => r.paidCents === null).map((r) => shownOf(r))) + undatedLeft;
  return {
    markedPaidCents: paidOf(marked),
    markedCents: sum(marked.map((r) => shownOf(r))),
    rows: rows.map((r) => ({
      id: r.id,
      categoryId: r.categoryId,
      marked: r.marked === true,
      name: r.name,
      dueDate: r.dueDate,
      paid: r.paidCents !== null,
      status: billState(r, today),
      planCents: r.paidCents === null ? shownOf(r) : shownCents(r.planCents, whole),
      paidCents: r.paidCents === null ? null : shownOf(r),
      shownCents: shownOf(r),
      editPlanCents: r.lineCents,
    })),
    paidCents: paidOf(rows),
    leftCents: left,
    totalCents: paidOf(rows) + left,
  };
};

interface FixedRow {
  id?: string;
  spentCents: number;
  planCents: number;
}

interface FixedFigures {
  spentCents: number;
  plannedCents: number;
  rows?: FixedRow[];
}

export const billsCardFigures = (
  fixed: FixedFigures | undefined,
  view: BillsView,
): { paidCents: number; totalCents: number } => {
  // Paid is actual charges, counted per category up to its plan, so paid is always part of total
  // and the left figure still equals the unpaid rows. A paid bill counts its whole plan, so it stays
  // paid when its charge moves to another category. Spending with no plan and no bill is all paid.
  const bills = new Map(view.rows.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const rows = fixed?.rows ?? [
    { spentCents: fixed?.spentCents ?? 0, planCents: fixed?.plannedCents ?? 0 },
  ];
  const unplanned = sum(
    (fixed?.rows ?? [])
      .filter((r) => r.planCents === 0 && !bills.has(r.id ?? ""))
      .map((r) => Math.max(0, r.spentCents)),
  );
  const paid = rows.map((r) =>
    bills.get(r.id ?? "")?.paid ? r.planCents : Math.max(0, Math.min(r.spentCents, r.planCents)),
  );
  return {
    paidCents: sum(paid) + unplanned + view.markedPaidCents,
    totalCents: (fixed?.plannedCents ?? 0) + unplanned + view.markedCents,
  };
};

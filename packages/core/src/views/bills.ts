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
  rolloverCents?: number;
  unbilledCents?: number;
}

interface FixedFigures {
  spentCents: number;
  plannedCents: number;
  rows?: FixedRow[];
  unbudgeted?: true;
}

export const billsCardFigures = (
  fixed: FixedFigures | undefined,
  view: BillsView,
): { paidCents: number; totalCents: number } => {
  // Paid is counted per category up to its plan and rollover, so it agrees with Bills left. A bill
  // counts its whole plan once paid and nothing before, so paid agrees with the row's status, also
  // when the charge moved to another category. A row with neither counts all it spent in both.
  const bills = new Map(view.rows.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const rows = fixed?.rows ?? [
    { spentCents: fixed?.spentCents ?? 0, planCents: fixed?.plannedCents ?? 0 },
  ];
  const capOf = (r: FixedRow) => Math.max(0, r.planCents + (r.rolloverCents ?? 0));
  const ownOf = (r: FixedRow) => r.unbilledCents ?? r.spentCents;
  const unplanned = sum(
    (fixed?.rows ?? [])
      .filter((r) => capOf(r) === 0 && !bills.has(r.id ?? ""))
      .map((r) => Math.max(0, ownOf(r))),
  );
  const paid = rows.map((r) => {
    const bill = bills.get(r.id ?? "");
    if (bill) return bill.paid ? r.planCents : 0;
    return Math.min(ownOf(r), capOf(r));
  });
  // With no plan, the card counts the bills themselves.
  if (fixed?.unbudgeted)
    return { paidCents: view.paidCents + unplanned, totalCents: view.totalCents + unplanned };
  return {
    paidCents: sum(paid) + unplanned + view.markedPaidCents,
    totalCents: (fixed?.plannedCents ?? 0) + unplanned + view.markedCents,
  };
};
